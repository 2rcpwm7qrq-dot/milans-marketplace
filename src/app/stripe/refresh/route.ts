import { NextResponse } from "next/server";
import { origin, paymentsReady, rpc, stripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Stripe sends the seller here when an onboarding link expired: make a new one.
export async function GET(req: Request) {
  const u = new URL(req.url);
  const listing = u.searchParams.get("listing") ?? "";
  const key = u.searchParams.get("key") ?? "";
  const back = new URL(`/manage/${listing}?key=${key}`, u.origin);
  if (!paymentsReady()) return NextResponse.redirect(back);
  try {
    const s = await rpc<{ stripe_account_id: string | null }>("seller_for_listing", { p_listing: listing, p_token: key });
    if (!s.stripe_account_id) return NextResponse.redirect(back);
    const site = await origin();
    const q = `listing=${listing}&key=${key}`;
    const link = await stripe!.accountLinks.create({
      account: s.stripe_account_id,
      type: "account_onboarding",
      refresh_url: `${site}/stripe/refresh?${q}`,
      return_url: `${site}/stripe/return?${q}`,
    });
    return NextResponse.redirect(link.url);
  } catch {
    return NextResponse.redirect(back);
  }
}
