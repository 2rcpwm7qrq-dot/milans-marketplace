-- Milan's Marketplace: listings, buyer messages, listing photos.
-- No login. Sellers get a private manage link (a random token) when they list.
-- Seller emails and manage tokens are never readable by visitors: only the
-- columns granted below can be selected, and writes go through functions.

create table if not exists public.listings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 80),
  description text not null check (char_length(btrim(description)) between 1 and 2000),
  price numeric(12, 2) not null check (price >= 0 and price < 10000000),
  category text not null check (category in (
    'electronics', 'furniture', 'home-garden', 'clothing',
    'vehicles', 'sports', 'hobbies', 'free'
  )),
  location text check (location is null or char_length(location) <= 60),
  seller_name text not null default 'Seller' check (char_length(btrim(seller_name)) between 1 and 40),
  seller_email text not null check (seller_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  image_url text not null,
  status text not null default 'active' check (status in ('active', 'sold')),
  manage_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create index if not exists listings_created_idx on public.listings (created_at desc);
create index if not exists listings_category_idx on public.listings (category, created_at desc);

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references public.listings (id) on delete cascade,
  buyer_name text not null check (char_length(btrim(buyer_name)) between 1 and 60),
  buyer_email text not null check (buyer_email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists messages_listing_idx on public.messages (listing_id, created_at desc);

alter table public.listings enable row level security;
alter table public.messages enable row level security;

-- Visitors can read listings, but only the public columns.
revoke all on public.listings from anon, authenticated;
grant select (id, title, description, price, category, location, seller_name,
              image_url, status, created_at)
  on public.listings to anon, authenticated;

drop policy if exists "Anyone can browse listings" on public.listings;
create policy "Anyone can browse listings" on public.listings
  for select to anon, authenticated using (true);

-- Messages are private: no direct access at all.
revoke all on public.messages from anon, authenticated;

-- Create a listing. Returns the id and the seller's private manage token.
create or replace function public.create_listing(
  p_title text, p_description text, p_price numeric, p_category text,
  p_seller_email text, p_image_url text,
  p_seller_name text default null, p_location text default null
) returns json
language plpgsql security definer set search_path = public as $$
declare
  rec public.listings;
begin
  if p_image_url is null
     or p_image_url not like '%/storage/v1/object/public/listing-photos/%' then
    raise exception 'Please add a photo';
  end if;
  insert into public.listings (title, description, price, category, seller_email,
                               image_url, seller_name, location)
  values (btrim(p_title), btrim(p_description), round(p_price, 2), p_category,
          lower(btrim(p_seller_email)), p_image_url,
          coalesce(nullif(btrim(p_seller_name), ''), 'Seller'),
          nullif(btrim(p_location), ''))
  returning * into rec;
  return json_build_object('id', rec.id, 'manage_token', rec.manage_token);
end $$;

-- Save a buyer's message. Returns what the server needs to email the seller.
create or replace function public.send_message(
  p_listing uuid, p_buyer_name text, p_buyer_email text, p_body text
) returns json
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
  m public.messages;
begin
  select * into l from public.listings where id = p_listing;
  if not found then raise exception 'Listing not found'; end if;
  insert into public.messages (listing_id, buyer_name, buyer_email, body)
  values (p_listing, btrim(p_buyer_name), lower(btrim(p_buyer_email)), btrim(p_body))
  returning * into m;
  return json_build_object('message_id', m.id, 'seller_email', l.seller_email,
                           'seller_name', l.seller_name, 'title', l.title);
end $$;

-- Seller's inbox, unlocked by the manage token.
create or replace function public.seller_inbox(p_listing uuid, p_token uuid)
returns json
language plpgsql security definer set search_path = public as $$
declare
  l public.listings;
begin
  select * into l from public.listings where id = p_listing and manage_token = p_token;
  if not found then raise exception 'This seller link is not valid'; end if;
  return json_build_object(
    'listing', json_build_object('id', l.id, 'title', l.title, 'price', l.price,
      'status', l.status, 'image_url', l.image_url, 'seller_email', l.seller_email),
    'messages', coalesce((
      select json_agg(json_build_object('id', m.id, 'buyer_name', m.buyer_name,
        'buyer_email', m.buyer_email, 'body', m.body, 'created_at', m.created_at)
        order by m.created_at desc)
      from public.messages m where m.listing_id = l.id), '[]'::json));
end $$;

create or replace function public.set_listing_status(p_listing uuid, p_token uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.listings set status = p_status
  where id = p_listing and manage_token = p_token;
  if not found then raise exception 'This seller link is not valid'; end if;
end $$;

create or replace function public.delete_listing(p_listing uuid, p_token uuid)
returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from public.listings where id = p_listing and manage_token = p_token;
  if not found then raise exception 'This seller link is not valid'; end if;
end $$;

revoke all on function public.create_listing(text, text, numeric, text, text, text, text, text) from public;
revoke all on function public.send_message(uuid, text, text, text) from public;
revoke all on function public.seller_inbox(uuid, uuid) from public;
revoke all on function public.set_listing_status(uuid, uuid, text) from public;
revoke all on function public.delete_listing(uuid, uuid) from public;
grant execute on function public.create_listing(text, text, numeric, text, text, text, text, text) to anon, authenticated;
grant execute on function public.send_message(uuid, text, text, text) to anon, authenticated;
grant execute on function public.seller_inbox(uuid, uuid) to anon, authenticated;
grant execute on function public.set_listing_status(uuid, uuid, text) to anon, authenticated;
grant execute on function public.delete_listing(uuid, uuid) to anon, authenticated;

-- Photos: public bucket, images only, 5 MB cap.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('listing-photos', 'listing-photos', true, 5242880,
        array['image/jpeg','image/png','image/webp','image/gif','image/heic','image/heif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Anyone can upload listing photos" on storage.objects;
create policy "Anyone can upload listing photos" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'listing-photos');
