# Marketplace

A mini Facebook-style marketplace for SUpost Hiring Tests 3 and 4, built with **React + Next.js 15**, **Supabase** (Postgres + Storage) and hosted on **Vercel**.

Live: https://milans-marketplace.vercel.app

## What it does

- **Create listing**: photo, title, description, price, email and category (plus optional name and location). The photo is resized in the browser, uploaded to Supabase Storage, and the listing is saved in Postgres.
- **Browse**: all listings on the home page, newest first, with category tabs and a grid or list view.
- **Search** (bonus): keyword search across titles, descriptions and locations, combined with the category tabs.
- **Listing page**: large photo, price, full details and the seller.
- **Message Seller**: the buyer's name, email and message are saved in Supabase. If an email provider is set (bonus), the seller also gets a real email they can reply to.
- **Seller inbox**: no login. When you list, you get a private seller link (and an email, if set up) to read messages, mark the item sold or remove it.

## Test 4: Stripe Connect payments

Everything runs in Stripe's sandbox (test mode).

- **Connect with Stripe**: on the seller page, a seller connects a Stripe Express account and finishes Stripe's hosted onboarding (Account Links). The connected account id is saved in Supabase (`sellers`), one account per seller email, so it covers all of that seller's listings.
- **Buy Now**: only listings whose seller has an active `transfers` capability show Buy Now (a computed `can_buy` column, so the seller's email never reaches the browser). It opens Stripe Checkout for the item's price.
- **Pay the seller**: a destination charge (`transfer_data.destination`) sends the payment to the seller's connected account, and `application_fee_amount` keeps a 10% platform fee (`PLATFORM_FEE_PERCENT`).
- **Order confirmation**: an order row is saved when checkout starts. The Stripe webhook (`/api/stripe/webhook`, signature-verified, then re-reads the session from Stripe) marks it paid and the listing Sold. Duplicate or out-of-order events are harmless. The buyer lands on a success page with the price split.
- **Seller view**: the seller page shows sales, what they earned after fees, and a button to their Stripe Express dashboard.

Setup: run `supabase/stripe.sql`, set `STRIPE_SECRET_KEY` (test key) and `SERVER_SECRET` on Vercel, put the SHA-256 of `SERVER_SECRET` in `private.config`, then open `/api/stripe/setup?key=SERVER_SECRET` once to register the webhook endpoints (their signing secrets are kept server-side in Supabase). Secret keys are never committed.

## Privacy by design

Visitors can only read the public columns of a listing. The seller's email and private seller token are never sent to the browser, and messages can only be read with the seller link. Writes go through small Postgres functions (`create_listing`, `send_message`, `seller_inbox`, `set_listing_status`, `delete_listing`). See [`supabase/schema.sql`](supabase/schema.sql).

## Run it

1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Copy `.env.example` to `.env.local` and add your project URL and publishable key.
3. `npm install && npm run dev`

Real email is optional: set `RESEND_API_KEY` (and `MAIL_FROM`), or `SMTP_USER` + `SMTP_PASS` for any SMTP account such as Gmail with an app password.

Built with help from AI coding tools.
