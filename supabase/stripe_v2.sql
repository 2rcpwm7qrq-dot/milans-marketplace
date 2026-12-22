-- Test 4, part 2: order lifecycle for the locked Stripe Connect setup
-- (order saved before calling Stripe, refunds, disputes). Run after stripe.sql.

alter table public.orders alter column checkout_session_id drop not null;
alter table public.orders drop constraint if exists orders_status_check;
alter table public.orders add constraint orders_status_check
  check (status in ('pending', 'paid', 'expired', 'refund_pending', 'refunded', 'disputed'));
alter table public.orders add column if not exists refunded_at timestamptz;
alter table public.orders add column if not exists disputed_at timestamptz;
create index if not exists orders_pi_idx on public.orders (payment_intent_id);

drop function if exists public.start_order(text, uuid, text, text, integer, integer, text);

-- Save the order before calling Stripe; its id is the idempotency key.
create or replace function public.create_order(
  p_secret text, p_listing uuid, p_account text, p_amount integer, p_fee integer, p_currency text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  perform private.check_server(p_secret);
  insert into public.orders (listing_id, listing_title, seller_account_id, amount_total, platform_fee, currency)
  select l.id, l.title, p_account, p_amount, p_fee, p_currency
  from public.listings l where l.id = p_listing and l.status = 'active'
  returning id into new_id;
  if new_id is null then raise exception 'Listing is not for sale'; end if;
  return new_id;
end $$;

create or replace function public.attach_session(p_secret text, p_order uuid, p_session text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  update public.orders set checkout_session_id = p_session where id = p_order;
end $$;

-- Paid order -> refunded (charge.refunded webhook). The item is for sale again.
create or replace function public.mark_refunded(p_secret text, p_payment_intent text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  perform private.check_server(p_secret);
  update public.orders set status = 'refunded', refunded_at = coalesce(refunded_at, now())
   where payment_intent_id = p_payment_intent and status in ('paid', 'refund_pending', 'disputed')
  returning * into o;
  if found then
    update public.listings set status = 'active' where id = o.listing_id;
  end if;
end $$;

-- charge.dispute.created webhook.
create or replace function public.mark_disputed(p_secret text, p_payment_intent text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  update public.orders set status = 'disputed', disputed_at = coalesce(disputed_at, now())
   where payment_intent_id = p_payment_intent and status in ('paid', 'refund_pending');
end $$;

-- The seller (manage token) may refund only their own orders.
create or replace function public.order_for_refund(p_secret text, p_listing uuid, p_token uuid, p_order uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  s public.sellers;
  o public.orders;
begin
  perform private.check_server(p_secret);
  select * into l from public.listings where id = p_listing and manage_token = p_token;
  if not found then raise exception 'This seller link is not valid'; end if;
  select * into s from public.sellers where email = l.seller_email;
  select * into o from public.orders where id = p_order and seller_account_id = s.stripe_account_id;
  if not found then raise exception 'Order not found'; end if;
  return json_build_object('payment_intent_id', o.payment_intent_id, 'status', o.status);
end $$;

create or replace function public.mark_refund_requested(p_secret text, p_order uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  update public.orders set status = 'refund_pending' where id = p_order and status = 'paid';
end $$;

-- Seller page: include every order that was paid, with its status.
create or replace function public.seller_for_listing(p_secret text, p_listing uuid, p_token uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  s public.sellers;
begin
  perform private.check_server(p_secret);
  select * into l from public.listings where id = p_listing and manage_token = p_token;
  if not found then raise exception 'This seller link is not valid'; end if;
  select * into s from public.sellers where email = l.seller_email;
  return json_build_object(
    'email', l.seller_email, 'seller_name', l.seller_name,
    'stripe_account_id', s.stripe_account_id,
    'charges_enabled', coalesce(s.charges_enabled, false),
    'payouts_enabled', coalesce(s.payouts_enabled, false),
    'details_submitted', coalesce(s.details_submitted, false),
    'orders', coalesce((
      select json_agg(json_build_object('id', o.id, 'listing_title', o.listing_title,
        'amount_total', o.amount_total, 'platform_fee', o.platform_fee, 'currency', o.currency,
        'buyer_email', o.buyer_email, 'buyer_name', o.buyer_name, 'paid_at', o.paid_at,
        'status', o.status)
        order by o.paid_at desc)
      from public.orders o
      where o.status in ('paid', 'refund_pending', 'refunded', 'disputed')
        and s.stripe_account_id is not null
        and o.seller_account_id = s.stripe_account_id), '[]'::json));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'create_order(text, uuid, text, integer, integer, text)', 'attach_session(text, uuid, text)',
    'mark_refunded(text, text)', 'mark_disputed(text, text)',
    'order_for_refund(text, uuid, uuid, uuid)', 'mark_refund_requested(text, uuid)',
    'seller_for_listing(text, uuid, uuid)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

create or replace function public.save_webhook_secret(p_secret text, p_name text, p_value text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  if p_name not in ('whsec_platform', 'whsec_connect', 'whsec_thin') then raise exception 'Bad name'; end if;
  insert into private.config (name, value) values (p_name, p_value)
  on conflict (name) do update set value = excluded.value;
end $$;

-- Which of these listings can be bought now. (A computed column can't be used
-- because visitors only have column-level SELECT on listings.)
create or replace function public.buyable_listing_ids(p_ids uuid[])
returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(l.id), '{}') from public.listings l
  join public.sellers s on s.email = l.seller_email and s.charges_enabled
  where l.id = any(p_ids) and l.status = 'active' and l.price >= 0.5;
$$;
revoke all on function public.buyable_listing_ids(uuid[]) from public;
grant execute on function public.buyable_listing_ids(uuid[]) to anon, authenticated;
