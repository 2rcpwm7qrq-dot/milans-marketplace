-- Test 4: Stripe Connect. Run after schema.sql. Safe to run again.
--
-- Sellers connect a Stripe Express account; buyers pay with Stripe Checkout;
-- the payment goes to the seller minus a platform fee; a Stripe webhook
-- records the order and marks the listing sold.
--
-- The app only has the public (anon) Supabase key, so every write below goes
-- through a function that first checks a server secret. Only a hash of that
-- secret lives in the database (private.config, row 'server_secret_sha256');
-- the secret itself is an environment variable on Vercel, never in the browser.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.config (
  name text primary key,
  value text not null
);
revoke all on private.config from public, anon, authenticated;

create or replace function private.check_server(p_secret text)
returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  want text;
begin
  select value into want from private.config where name = 'server_secret_sha256';
  if want is null or p_secret is null
     or encode(extensions.digest(p_secret, 'sha256'), 'hex') <> want then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
end $$;
revoke all on function private.check_server(text) from public, anon, authenticated;

-- One row per seller email: their Stripe connected account.
create table if not exists public.sellers (
  email text primary key check (email = lower(email)),
  stripe_account_id text unique not null,
  charges_enabled boolean not null default false,
  payouts_enabled boolean not null default false,
  details_submitted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.sellers enable row level security;
revoke all on public.sellers from anon, authenticated;

-- One row per Checkout Session.
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid references public.listings (id) on delete set null,
  listing_title text not null,
  checkout_session_id text unique not null,
  payment_intent_id text,
  seller_account_id text not null,
  amount_total integer not null,          -- in cents
  platform_fee integer not null,          -- in cents
  currency text not null default 'usd',
  buyer_email text,
  buyer_name text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'expired')),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create index if not exists orders_listing_idx on public.orders (listing_id, created_at desc);
alter table public.orders enable row level security;
revoke all on public.orders from anon, authenticated;

-- Visitors may see whether a listing can be bought right now (its seller has
-- finished Stripe onboarding), without seeing who the seller is.
-- PostgREST exposes this as a computed column: select=...,can_buy
create or replace function public.can_buy(l public.listings)
returns boolean
language sql stable security definer set search_path = public as $$
  select l.status = 'active' and l.price >= 0.5 and exists (
    select 1 from public.sellers s
    where s.email = l.seller_email and s.charges_enabled);
$$;
revoke all on function public.can_buy(public.listings) from public;
grant execute on function public.can_buy(public.listings) to anon, authenticated;

-- ---------- server-only functions (need the server secret) ----------

-- Seller for a listing, unlocked by the listing's manage token.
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
        'buyer_email', o.buyer_email, 'buyer_name', o.buyer_name, 'paid_at', o.paid_at)
        order by o.paid_at desc)
      from public.orders o
      where o.status = 'paid' and s.stripe_account_id is not null
        and o.seller_account_id = s.stripe_account_id), '[]'::json));
end $$;

-- Save a new connected account for a seller (first time they press Connect).
create or replace function public.link_seller(p_secret text, p_email text, p_account text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  insert into public.sellers (email, stripe_account_id)
  values (lower(btrim(p_email)), p_account)
  on conflict (email) do update
    set stripe_account_id = excluded.stripe_account_id, updated_at = now();
end $$;

-- Keep a seller's onboarding status in sync (return page + account.updated webhook).
create or replace function public.sync_seller(
  p_secret text, p_account text, p_charges boolean, p_payouts boolean, p_details boolean
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  update public.sellers
     set charges_enabled = p_charges, payouts_enabled = p_payouts,
         details_submitted = p_details, updated_at = now()
   where stripe_account_id = p_account;
end $$;

-- What the server needs to start a checkout for a listing.
create or replace function public.listing_for_checkout(p_secret text, p_listing uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  s public.sellers;
begin
  perform private.check_server(p_secret);
  select * into l from public.listings where id = p_listing;
  if not found then raise exception 'Listing not found'; end if;
  select * into s from public.sellers where email = l.seller_email;
  return json_build_object('id', l.id, 'title', l.title, 'price', l.price,
    'image_url', l.image_url, 'status', l.status, 'seller_name', l.seller_name,
    'stripe_account_id', s.stripe_account_id,
    'charges_enabled', coalesce(s.charges_enabled, false));
end $$;

create or replace function public.start_order(
  p_secret text, p_listing uuid, p_session text, p_account text,
  p_amount integer, p_fee integer, p_currency text
) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  insert into public.orders (listing_id, listing_title, checkout_session_id,
                             seller_account_id, amount_total, platform_fee, currency)
  select p_listing, l.title, p_session, p_account, p_amount, p_fee, p_currency
  from public.listings l where l.id = p_listing
  on conflict (checkout_session_id) do nothing;
end $$;

-- Called by the webhook once Stripe says the session is paid. Idempotent.
create or replace function public.complete_order(
  p_secret text, p_session text, p_payment_intent text,
  p_amount integer, p_buyer_email text, p_buyer_name text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  perform private.check_server(p_secret);
  update public.orders
     set status = 'paid',
         paid_at = coalesce(paid_at, now()),
         payment_intent_id = coalesce(p_payment_intent, payment_intent_id),
         amount_total = coalesce(p_amount, amount_total),
         buyer_email = coalesce(lower(nullif(btrim(p_buyer_email), '')), buyer_email),
         buyer_name = coalesce(nullif(btrim(p_buyer_name), ''), buyer_name)
   where checkout_session_id = p_session
  returning * into o;
  if not found then raise exception 'Order not found'; end if;
  update public.listings set status = 'sold' where id = o.listing_id;
  return row_to_json(o);
end $$;

create or replace function public.expire_order(p_secret text, p_session text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  update public.orders set status = 'expired'
   where checkout_session_id = p_session and status = 'pending';
end $$;

-- Order details for the buyer's success page.
create or replace function public.order_by_session(p_secret text, p_session text)
returns json
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
begin
  perform private.check_server(p_secret);
  select * into o from public.orders where checkout_session_id = p_session;
  if not found then return null; end if;
  return json_build_object('id', o.id, 'listing_id', o.listing_id, 'listing_title', o.listing_title,
    'amount_total', o.amount_total, 'platform_fee', o.platform_fee, 'currency', o.currency,
    'buyer_email', o.buyer_email, 'status', o.status, 'paid_at', o.paid_at,
    'image_url', (select image_url from public.listings where id = o.listing_id),
    'seller_name', (select seller_name from public.listings where id = o.listing_id));
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'seller_for_listing(text, uuid, uuid)', 'link_seller(text, text, text)',
    'sync_seller(text, text, boolean, boolean, boolean)', 'listing_for_checkout(text, uuid)',
    'start_order(text, uuid, text, text, integer, integer, text)',
    'complete_order(text, text, text, integer, text, text)', 'expire_order(text, text)',
    'order_by_session(text, text)'
  ] loop
    execute format('revoke all on function public.%s from public', f);
    execute format('grant execute on function public.%s to anon, authenticated', f);
  end loop;
end $$;

-- Finally, set the hash of the server secret (run once, with your own value):
-- insert into private.config (name, value)
-- values ('server_secret_sha256', encode(extensions.digest('<SERVER_SECRET>', 'sha256'), 'hex'))
-- on conflict (name) do update set value = excluded.value;

-- Webhook signing secrets, saved by /api/stripe/setup when it registers the
-- endpoints (Stripe shows a secret only once, at creation).
create or replace function public.save_webhook_secret(p_secret text, p_name text, p_value text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  if p_name not in ('whsec_platform', 'whsec_connect') then raise exception 'Bad name'; end if;
  insert into private.config (name, value) values (p_name, p_value)
  on conflict (name) do update set value = excluded.value;
end $$;

create or replace function public.webhook_secrets(p_secret text)
returns text[]
language plpgsql security definer set search_path = public as $$
begin
  perform private.check_server(p_secret);
  return array(select value from private.config where name like 'whsec_%');
end $$;

revoke all on function public.save_webhook_secret(text, text, text) from public;
revoke all on function public.webhook_secrets(text) from public;
grant execute on function public.save_webhook_secret(text, text, text) to anon, authenticated;
grant execute on function public.webhook_secrets(text) to anon, authenticated;
