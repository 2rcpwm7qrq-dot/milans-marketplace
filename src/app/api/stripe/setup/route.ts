import { SERVER_SECRET, STRIPE_API_VERSION, origin, rpc, stripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const PLATFORM_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
  "payment_intent.succeeded",
  "payment_intent.payment_failed",
  "charge.refunded",
  "charge.dispute.created",
] as const;
const CONNECT_EVENTS = ["payout.failed"] as const;
const THIN_EVENTS = [
  "v2.core.account.updated",
  "v2.core.account[requirements].updated",
  "v2.core.account[configuration.recipient].capability_status_updated",
];

// One-time helper: registers this site's webhook endpoints in Stripe on the
// pinned API version, and keeps their signing secrets server-side in Supabase.
// Idempotent. Protected by the server secret: /api/stripe/setup?key=...
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  if (!stripe || !SERVER_SECRET || key !== SERVER_SECRET) return new Response("Not found", { status: 404 });

  const site = await origin();
  const url = `${site}/api/stripe/webhook`;
  const result: Record<string, string> = {};

  const existing = await stripe.webhookEndpoints.list({ limit: 100 });
  for (const [name, events, connect] of [
    ["platform", PLATFORM_EVENTS, false],
    ["connect", CONNECT_EVENTS, true],
  ] as const) {
    const description = `Milan's Marketplace (${name})`;
    const found = existing.data.find((e) => e.url === url && e.description === description);
    if (found) {
      await stripe.webhookEndpoints.update(found.id, { enabled_events: [...events], disabled: false });
      result[name] = `updated ${found.id}`;
    } else {
      const created = await stripe.webhookEndpoints.create({
        url,
        enabled_events: [...events],
        connect,
        api_version: STRIPE_API_VERSION,
        description,
      });
      // Stripe only returns the signing secret at creation: keep it in Supabase.
      await rpc("save_webhook_secret", { p_name: `whsec_${name}`, p_value: created.secret });
      result[name] = `created ${created.id}`;
    }
  }

  // Accounts v2 thin events go to an event destination.
  const thinUrl = `${site}/api/stripe/thin`;
  const destinations = await stripe.v2.core.eventDestinations.list({ include: ["webhook_endpoint.url"] });
  const thin = destinations.data.find((d) => d.webhook_endpoint?.url === thinUrl);
  if (thin) {
    result.thin = `exists ${thin.id}`;
  } else {
    const created = await stripe.v2.core.eventDestinations.create({
      name: "milans-marketplace-accounts",
      type: "webhook_endpoint",
      event_payload: "thin",
      enabled_events: THIN_EVENTS,
      events_from: ["@self"],
      webhook_endpoint: { url: thinUrl },
      include: ["webhook_endpoint.signing_secret"],
    });
    await rpc("save_webhook_secret", { p_name: "whsec_thin", p_value: created.webhook_endpoint?.signing_secret });
    result.thin = `created ${created.id}`;
  }
  return Response.json({ url, thinUrl, ...result });
}
