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
    status: "paid" | "refund_pending" | "refunded" | "disputed";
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

// Stripe-hosted onboarding: a fresh v2 Account Link is made on demand each
// time (links are never stored or emailed).
async function onboardingLink(accountId: string, listingId: string, token: string) {
  const site = await origin();
  const q = `listing=${listingId}&key=${token}`;
  const link = await stripe!.v2.core.accountLinks.create({
    account: accountId,
    use_case: {
      type: "account_onboarding",
      account_onboarding: {
        configurations: ["recipient"],
        refresh_url: `${site}/stripe/refresh?${q}`,
        return_url: `${site}/stripe/return?${q}`,
      },
    },
  } as Parameters<NonNullable<typeof stripe>["v2"]["core"]["accountLinks"]["create"]>[0]);
  return link.url;
}

// "Connect with Stripe": creates the seller's connected account the first
// time (Accounts v2, recipient configuration, Express dashboard, platform
// collects fees and covers losses), then sends them to Stripe's onboarding.
export async function connectStripe(formData: FormData) {
  const listingId = String(formData.get("listing") ?? "");
  const token = String(formData.get("key") ?? "");
  if (!paymentsReady()) throw new Error("Payments aren't set up yet.");

  const seller = await rpc<SellerInfo>("seller_for_listing", { p_listing: listingId, p_token: token });
  let accountId = seller.stripe_account_id;
  if (!accountId) {
    const acct = await stripe!.v2.core.accounts.create(
      {
        contact_email: seller.email,
        display_name: seller.seller_name,
        dashboard: "express",
        identity: {
          country: process.env.SELLER_COUNTRY ?? "nl",
          entity_type: "individual",
        },
        configuration: {
          recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } },
        },
        defaults: {
          responsibilities: { fees_collector: "application", losses_collector: "application" },
        },
        include: ["configuration.recipient", "requirements"],
        metadata: { seller_email: seller.email },
      },
      { idempotencyKey: `v2-seller-${seller.email}` },
    );
    accountId = acct.id;
    // Saved on the server against the seller's email; never taken from the browser.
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

  // Save the order first, then use its id as the idempotency key.
  const orderId = await rpc<string>("create_order", {
    p_listing: l.id,
    p_account: l.stripe_account_id,
    p_amount: amount,
    p_fee: fee,
    p_currency: CURRENCY,
  });

  const session = await stripe!.checkout.sessions.create(
    {
      mode: "payment",
      client_reference_id: orderId,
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
        // Destination charge on the platform; no on_behalf_of.
        application_fee_amount: fee,
        transfer_data: { destination: l.stripe_account_id! },
        description: `Marketplace: ${l.title}`,
        metadata: { listing_id: l.id, order_id: orderId },
      },
      metadata: { listing_id: l.id, order_id: orderId, seller_account: l.stripe_account_id! },
      expires_at: Math.floor(Date.now() / 1000) + 30 * 60,
      success_url: `${site}/order/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${site}/listing/${l.id}?pay=cancelled`,
    },
    { idempotencyKey: `checkout-${orderId}` },
  );

  await rpc("attach_session", { p_order: orderId, p_session: session.id });
  redirect(session.url!);
}

// Refund a paid order (seller page). Destination charge: the refund comes from
// the platform, the seller's share is pulled back (reverse_transfer) and the
// platform fee is returned too. The charge.refunded webhook updates the order.
export async function refundOrder(formData: FormData) {
  const listingId = String(formData.get("listing") ?? "");
  const token = String(formData.get("key") ?? "");
  const orderId = String(formData.get("order") ?? "");
  if (!paymentsReady()) throw new Error("Payments aren't set up yet.");
  const o = await rpc<{ payment_intent_id: string | null; status: string }>("order_for_refund", {
    p_listing: listingId,
    p_token: token,
    p_order: orderId,
  });
  if (o.status === "paid" && o.payment_intent_id) {
    await stripe!.refunds.create(
      { payment_intent: o.payment_intent_id, reverse_transfer: true, refund_application_fee: true },
      { idempotencyKey: `refund-${orderId}` },
    );
    await rpc("mark_refund_requested", { p_order: orderId });
  }
  redirect(`/manage/${listingId}?key=${token}&refunded=1`);
}
