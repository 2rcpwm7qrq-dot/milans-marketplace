import type Stripe from "stripe";
import { completeFromSession, paymentsReady, rpc, stripe, syncAccount, webhookSecrets } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Stripe webhook. Confirms payments (marks the order paid and the listing sold)
// and keeps sellers' onboarding status in sync.
//
// Verification: the Stripe-Signature header is checked against the endpoint
// signing secrets. Only if no secret is configured at all, the event is
// fetched back from Stripe by id instead, so only real events are acted on.
export async function POST(req: Request) {
  if (!paymentsReady()) return new Response("Payments not configured", { status: 503 });
  const raw = await req.text();

  let event: Stripe.Event;
  try {
    const secrets = await webhookSecrets();
    const sig = req.headers.get("stripe-signature") ?? "";
    if (secrets.length) {
      let verified: Stripe.Event | null = null;
      for (const secret of secrets) {
        try {
          verified = stripe!.webhooks.constructEvent(raw, sig, secret);
          break;
        } catch {}
      }
      if (!verified) throw new Error("Bad signature");
      event = verified;
    } else {
      const claimed = JSON.parse(raw) as { id?: string; account?: string };
      if (!claimed.id?.startsWith("evt_")) throw new Error("No event id");
      event = claimed.account
        ? await stripe!.events.retrieve(claimed.id, {}, { stripeAccount: claimed.account })
        : await stripe!.events.retrieve(claimed.id);
    }
  } catch (err) {
    console.error("webhook verification failed", err);
    return new Response("Invalid event", { status: 400 });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        // Read the session fresh from Stripe rather than trusting the payload.
        const session = await stripe!.checkout.sessions.retrieve((event.data.object as Stripe.Checkout.Session).id);
        await completeFromSession(session);
        break;
      }
      case "checkout.session.expired": {
        await rpc("expire_order", { p_session: (event.data.object as Stripe.Checkout.Session).id });
        break;
      }
      case "account.updated": {
        await syncAccount((event.data.object as Stripe.Account).id);
        break;
      }
    }
  } catch (err) {
    console.error(`webhook ${event.type} failed`, err);
    return new Response("Handler error", { status: 500 });
  }
  return Response.json({ received: true });
}
