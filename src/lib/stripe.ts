import "server-only";
import Stripe from "stripe";
import { headers } from "next/headers";
import { supabase } from "@/lib/supabase";

const key = process.env.STRIPE_SECRET_KEY;

export const stripe: Stripe | null = key ? new Stripe(key, { appInfo: { name: "Milan's Marketplace" } }) : null;

// Shared secret between this server and the Supabase functions that write
// sellers and orders. Never sent to the browser.
export const SERVER_SECRET = process.env.SERVER_SECRET ?? "";

export const PLATFORM_FEE_PERCENT = Number(process.env.PLATFORM_FEE_PERCENT ?? 10);
export const CURRENCY = "usd";

export function paymentsReady() {
  return !!stripe && !!supabase && !!SERVER_SECRET;
}

export function testMode() {
  return !key || key.startsWith("sk_test_") || key.startsWith("rk_test_");
}

export function toCents(price: number | string) {
  return Math.round(Number(price) * 100);
}

export function platformFee(amountCents: number) {
  return Math.round((amountCents * PLATFORM_FEE_PERCENT) / 100);
}

export async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "milans-marketplace.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

// Calls a server-only Supabase function with the server secret added.
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured");
  const { data, error } = await supabase.rpc(fn, { p_secret: SERVER_SECRET, ...args });
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data as T;
}

export async function syncAccount(accountId: string) {
  if (!stripe) return null;
  const acct = await stripe.accounts.retrieve(accountId);
  // A seller can be paid once their transfers capability is active.
  const ready = acct.capabilities?.transfers === "active";
  await rpc("sync_seller", {
    p_account: acct.id,
    p_charges: ready,
    p_payouts: !!acct.payouts_enabled,
    p_details: !!acct.details_submitted,
  });
  return acct;
}

// Marks the order paid and the listing sold, from a Checkout Session Stripe
// has confirmed as paid. Safe to call more than once.
export async function completeFromSession(session: Stripe.Checkout.Session) {
  if (session.payment_status !== "paid") return null;
  const pi = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
  return rpc("complete_order", {
    p_session: session.id,
    p_payment_intent: pi ?? null,
    p_amount: session.amount_total ?? null,
    p_buyer_email: session.customer_details?.email ?? null,
    p_buyer_name: session.customer_details?.name ?? null,
  });
}

// Webhook signing secrets. Set STRIPE_WEBHOOK_SECRET by hand, or let
// /api/stripe/setup register the endpoints and keep their secrets in Supabase
// (private schema, server-only), so nobody has to copy them.
export async function webhookSecrets(): Promise<string[]> {
  const out = (process.env.STRIPE_WEBHOOK_SECRET ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  try {
    const stored = await rpc<string[] | null>("webhook_secrets", {});
    if (stored) out.push(...stored);
  } catch {}
  return out;
}
