import { NextResponse } from "next/server";
import { paymentsReady, rpc, syncAccount } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Stripe sends the seller here after onboarding. Refresh their status, then
// take them back to their seller page.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const listing = u.searchParams.get("listing") ?? "";
  const key = u.searchParams.get("key") ?? "";
  if (paymentsReady()) {
    try {
      const s = await rpc<{ stripe_account_id: string | null }>("seller_for_listing", { p_listing: listing, p_token: key });
      if (s.stripe_account_id) await syncAccount(s.stripe_account_id);
    } catch {}
  }
  return NextResponse.redirect(new URL(`/manage/${listing}?key=${key}&stripe=done`, u.origin));
}
