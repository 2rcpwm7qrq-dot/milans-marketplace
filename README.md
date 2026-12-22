# Marketplace

A mini Facebook-style marketplace for SUpost Hiring Test 3, built with **React + Next.js 15**, **Supabase** (Postgres + Storage) and hosted on **Vercel**.

Live: https://milans-marketplace.vercel.app

## What it does

- **Create listing**: photo, title, description, price, email and category (plus optional name and location). The photo is resized in the browser, uploaded to Supabase Storage, and the listing is saved in Postgres.
- **Browse**: all listings on the home page, newest first, with category tabs and a grid or list view.
- **Search** (bonus): keyword search across titles, descriptions and locations, combined with the category tabs.
- **Listing page**: large photo, price, full details and the seller.
- **Message Seller**: the buyer's name, email and message are saved in Supabase. If an email provider is set (bonus), the seller also gets a real email they can reply to.
- **Seller inbox**: no login. When you list, you get a private seller link (and an email, if set up) to read messages, mark the item sold or remove it.

## Privacy by design

Visitors can only read the public columns of a listing. The seller's email and private seller token are never sent to the browser, and messages can only be read with the seller link. Writes go through small Postgres functions (`create_listing`, `send_message`, `seller_inbox`, `set_listing_status`, `delete_listing`). See [`supabase/schema.sql`](supabase/schema.sql).

## Run it

1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Copy `.env.example` to `.env.local` and add your project URL and publishable key.
3. `npm install && npm run dev`

Real email is optional: set `RESEND_API_KEY` (and `MAIL_FROM`), or `SMTP_USER` + `SMTP_PASS` for any SMTP account such as Gmail with an app password.

Built with help from AI coding tools.
