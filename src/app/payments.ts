"use server";

import { redirect } from "next/navigation";
import {
  CURRENCY,
  origin,
  paymentsReady,
  platformFee,
  rpc,
  stripe,
  syncAccount,
  toCents,
} from "@/lib/stripe";

type SellerInfo = {
  email: string;
  seller_name: string;
  stripe_account_id: string | null;
  charges_enabled: boolean;
  payouts_enabled: boolean;
  details_submitted: boolean;
  orders: {
    id: string;
    listing_title: string;
    amount_total: number;
    platform_fee: number;
    currency: string;
    buyer_email: string | null;
    buyer_name: string | null;
    paid_at: string;
  }[];
};

export type SellerPayments =
  | { ok: true; configured: true; seller: SellerInfo }
  | { ok: true; configured: false }
  | { ok: false; error: string };

export async function sellerPayments(listingId: string, token: string): Promise<SellerPayments> {
  if (!paymentsReady()) return { ok: true, configured: false };
  try {
    let seller = await rpc<SellerInfo>("seller_for_listing", { p_listing: listingId, p_token: token });
    // Refresh from Stripe while onboarding isn't finished, so the page is never stale.
    if (seller.stripe_account_id && !seller.charges_enabled) {
      await syncAccount(seller.stripe_account_id).catch(() => null);
      seller = await rpc<SellerInfo>("seller_for_listing", { p_listing: listingId, p_token: token });
    }
    return { ok: true, configured: true, seller };
  } catch {
    return { ok: false, error: "This seller link isn't valid." };
  }
}

async function onboardingLink(accountId: string, listingId: string, token: string) {
  const site = await origin();
  const q = `listing=${listingId}&key=${token}`;
  const link = await stripe!.accountLinks.create({
    account: accountId,
    type: "account_onboarding",
    refresh_url: `${site}/stripe/refresh?${q}`,
    return_url: `${site}/stripe/return?${q}`,
  });
  return link.url;
}

// "Connect with Stripe": creates the seller's Express account the first time,
// then sends them to Stripe's hosted onboarding.
export async function connectStripe(formData: FormData) {
  const listingId = String(formData.get("listing") ?? "");
  const token = String(formData.get("key") ?? "");
  if (!paymentsReady()) throw new Error("Payments aren't set up yet.");

  const seller = await rpc<SellerInfo>("seller_for_listing", { p_listing: listingId, p_token: token });
  let accountId = seller.stripe_account_id;
  if (!accountId) {
    const acct = await stripe!.accounts.create({
      email: seller.email,
      controller: {
        stripe_dashboard: { type: "express" },
        fees: { payer: "application" },
        losses: { payments: "application" },
      },
      // Destination charges: the platform takes the card payment, so sellers
      // only need to receive transfers (no card_payments capability).
      capabilities: { transfers: { requested: true } },
      business_type: "individual",
      business_profile: { product_description: "Second-hand items sold on Milan's Marketplace" },
      metadata: { seller_email: seller.email },
    }, { idempotencyKey: `connect-seller-${seller.email}` });
    accountId = acct.id;
    await rpc("link_seller", { p_email: seller.email, p_account: accountId });
  }
  redirect(await onboardingLink(accountId, listingId, token));
}

// Opens the seller's Stripe Express dashboard (balance, payouts).
export async function openStripeDashboard(formData: FormData) {
  const listingId = String(formData.get("listing") ?? "");
  const token = String(formData.get("key") ?? "");
  if (!paymentsReady()) throw new Error("Payments aren't set up yet.");
  const seller = await rpc<SellerInfo>("seller_for_listing", { p_listing: listingId, p_token: token });
  if (!seller.stripe_account_id) redirect(`/manage/${listingId}?key=${token}`);
  const login = await stripe!.accounts.createLoginLink(seller.stripe_account_id!);
  redirect(login.url);
}

type CheckoutListing = {
  id: string;
  title: string;
  price: number;
  image_url: string;
  status: "active" | "sold";
  seller_name: string;
  stripe_account_id: string | null;
  charges_enabled: boolean;
};

// "Buy Now": opens Stripe Checkout. The money goes to the seller's connected
// account (destination charge) and the marketplace keeps its fee.
export async function buyNow(formData: FormData) {
  const listingId = String(formData.get("listing") ?? "");
  if (!paymentsReady()) redirect(`/listing/${listingId}?pay=off`);

  const l = await rpc<CheckoutListing>("listing_for_checkout", { p_listing: listingId });
  if (l.status !== "active") redirect(`/listing/${listingId}?pay=sold`);
  if (!l.stripe_account_id || !l.charges_enabled) redirect(`/listing/${listingId}?pay=seller`);

  const amount = toCents(l.price);
  if (amount < 50) redirect(`/listing/${listingId}?pay=free`);
  const fee = platformFee(amount);
  const site = await origin();

  const session = await stripe!.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: CURRENCY,
          unit_amount: amount,
          product_data: {
            name: l.title,
            images: l.image_url.startsWith("https://") ? [l.image_url] : undefined,
            metadata: { listing_id: l.id },
          },
        },
      },
    ],
    payment_intent_data: {
      application_fee_amount: fee,
      transfer_data: { destination: l.stripe_account_id },
      description: `Marketplace: ${l.title}`,
      metadata: { listing_id: l.id },
    },
    metadata: { listing_id: l.id, seller_account: l.stripe_account_id },
    customer_creation: "if_required",
    expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
    success_url: `${site}/order/success?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${site}/listing/${l.id}?pay=cancelled`,
  });

  await rpc("start_order", {
    p_listing: l.id,
    p_session: session.id,
    p_account: l.stripe_account_id,
    p_amount: amount,
    p_fee: fee,
    p_currency: CURRENCY,
  });
  redirect(session.url!);
}
