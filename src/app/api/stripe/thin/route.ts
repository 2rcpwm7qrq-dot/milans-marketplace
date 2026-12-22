import { paymentsReady, stripe, syncAccount, webhookSecrets } from "@/lib/stripe";

export const dynamic = "force-dynamic";

// Stripe event destination for Accounts v2 thin events
// (v2.core.account.updated, [requirements].updated,
// [configuration.recipient].capability_status_updated). The notification only
// carries the account id; the current state is always read back from Stripe.
export async function POST(req: Request) {
  if (!paymentsReady()) return new Response("Payments not configured", { status: 503 });
  const secrets = await webhookSecrets();
  if (!secrets.length) return new Response("Webhook secret missing", { status: 500 });

  const raw = await req.text();
  const sig = req.headers.get("stripe-signature") ?? "";
  let note: ReturnType<NonNullable<typeof stripe>["parseEventNotification"]> | null = null;
  for (const secret of secrets) {
    try {
      note = stripe!.parseEventNotification(raw, sig, secret);
      break;
    } catch {}
  }
  if (!note) return new Response("Invalid signature", { status: 400 });

  try {
    const related = (note as { related_object?: { id?: string; type?: string } }).related_object;
    if (note.type.startsWith("v2.core.account") && related?.id) await syncAccount(related.id);
  } catch (err) {
    console.error(`thin event ${note.type} ${note.id} failed`, err);
    return new Response("Handler error", { status: 500 });
  }
  return Response.json({ received: true });
}
