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

Everything runs in Stripe's sandbox (test mode). The Connect setup follows the configuration chosen with Stripe for this platform: **Accounts v2** with the **recipient** configuration, **Express** dashboard, platform collects fees and covers losses, **destination charges**, **Stripe-hosted onboarding**.

- **Connect with Stripe**: on the seller page, a seller gets a v2 connected account (`POST /v2/core/accounts`, recipient config requesting `stripe_balance.stripe_transfers`) and is sent to Stripe-hosted onboarding through a v2 Account Link made on demand. The account id is saved in Supabase (`sellers`), one per seller email, covering all that seller's listings.
- **Buy Now**: shown only when the seller's `stripe_transfers` capability is `active` (a computed `can_buy` column, so the seller's email never reaches the browser). It opens Stripe Checkout for the item's price, computed on the server in cents.
- **Pay the seller**: destination charge (`transfer_data.destination`, no `on_behalf_of`) with `application_fee_amount` = 10% (`PLATFORM_FEE_PERCENT`). The order row is saved before Stripe is called and its id is the idempotency key.
- **Order confirmation**: signature-verified webhook (fails closed without a secret) handles `checkout.session.completed`, `payment_intent.succeeded/payment_failed`, `charge.refunded`, `charge.dispute.created`, `payout.failed`, plus Accounts v2 thin events on `/api/stripe/thin`. It re-reads objects from Stripe and updates Supabase idempotently: order paid, listing Sold. The buyer sees a success page with the price split.
- **Seller page**: sales, earnings after fees, refund button (refund with `reverse_transfer` + `refund_application_fee`), dispute status, and a link to the Stripe Express dashboard.

Setup: run `supabase/stripe.sql` then `supabase/stripe_v2.sql`; set `STRIPE_SECRET_KEY` (test key, live keys are refused) and `SERVER_SECRET` on Vercel; put the SHA-256 of `SERVER_SECRET` in `private.config`; open `/api/stripe/setup?key=SERVER_SECRET` once to register the webhook endpoints on the pinned API version (signing secrets are kept server-side in Supabase). Secret keys are never committed.

## Privacy by design

Visitors can only read the public columns of a listing. The seller's email and private seller token are never sent to the browser, and messages can only be read with the seller link. Writes go through small Postgres functions (`create_listing`, `send_message`, `seller_inbox`, `set_listing_status`, `delete_listing`). See [`supabase/schema.sql`](supabase/schema.sql).

## Run it

1. Create a Supabase project and run `supabase/schema.sql` in the SQL editor.
2. Copy `.env.example` to `.env.local` and add your project URL and publishable key.
3. `npm install && npm run dev`

Real email is optional: set `RESEND_API_KEY` (and `MAIL_FROM`), or `SMTP_USER` + `SMTP_PASS` for any SMTP account such as Gmail with an app password.

Built with help from AI coding tools.
