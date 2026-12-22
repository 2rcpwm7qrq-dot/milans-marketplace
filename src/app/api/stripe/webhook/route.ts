import type Stripe from "stripe";
import { completeFromSession, paymentsReady, rpc, stripe, syncAccount, webhookSecrets } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Stripe webhook for snapshot events (platform + connected accounts).
// Every request must carry a valid Stripe-Signature; with no signing secret
// configured it fails closed. Handlers are idempotent, so retries and
// out-of-order deliveries are harmless.
export async function POST(req: Request) {
  if (!paymentsReady()) return new Response("Payments not configured", { status: 503 });
  const secrets = await webhookSecrets();
  if (!secrets.length) return new Response("Webhook secret missing", { status: 500 });

  const raw = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  let event: Stripe.Event | null = null;
  for (const secret of secrets) {
    try {
      event = stripe!.webhooks.constructEvent(raw, sig, secret);
      break;
    } catch {}
  }
  if (!event) return new Response("Invalid signature", { status: 400 });

  try {
    await handle(event);
  } catch (err) {
    console.error(`webhook ${event.type} ${event.id} failed`, err);
    return new Response("Handler error", { status: 500 }); // Stripe retries
  }
  return Response.json({ received: true });
}

const piId = (pi: string | Stripe.PaymentIntent | null | undefined) => (typeof pi === "string" ? pi : pi?.id ?? null);

async function handle(event: Stripe.Event) {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      // Re-read from Stripe rather than trusting the payload.
      const session = await stripe!.checkout.sessions.retrieve(event.data.object.id);
      await completeFromSession(session);
      return;
    }
    case "checkout.session.expired":
      await rpc("expire_order", { p_session: event.data.object.id });
      return;
    case "payment_intent.succeeded": {
      // Usually already handled by checkout.session.completed; this covers
      // the case where that event is late or lost.
      const sessions = await stripe!.checkout.sessions.list({ payment_intent: event.data.object.id, limit: 1 });
      if (sessions.data[0]) await completeFromSession(sessions.data[0]);
      return;
    }
    case "payment_intent.payment_failed": {
      const pi = event.data.object;
      // Checkout shows the card error to the buyer and lets them retry; the
      // order stays pending until it succeeds or the session expires.
      console.info("payment failed", pi.id, pi.last_payment_error?.code, pi.last_payment_error?.message);
      return;
    }
    case "charge.refunded": {
      const charge = event.data.object;
      if (charge.refunded) await rpc("mark_refunded", { p_payment_intent: piId(charge.payment_intent) });
      return;
    }
    case "charge.dispute.created": {
      const dispute = event.data.object;
      await rpc("mark_disputed", { p_payment_intent: piId(dispute.payment_intent) });
      return;
    }
    case "payout.failed": {
      // A seller's payout bounced: refresh their status so the seller page shows it.
      if (event.account) await syncAccount(event.account);
      console.warn("payout failed", event.account, event.data.object.failure_code);
      return;
    }
  }
}
