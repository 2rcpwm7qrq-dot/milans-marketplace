import { SERVER_SECRET, origin, rpc, stripe } from "@/lib/stripe";

export const dynamic = "force-dynamic";

const PLATFORM_EVENTS = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.expired",
] as const;
const CONNECT_EVENTS = ["account.updated"] as const;

// One-time helper: registers this site's webhook endpoints in Stripe
// (one for the platform's own events, one for connected accounts).
// Idempotent. Protected by the server secret: /api/stripe/setup?key=...
export async function GET(req: Request) {
  const key = new URL(req.url).searchParams.get("key");
  if (!stripe || !SERVER_SECRET || key !== SERVER_SECRET) return new Response("Not found", { status: 404 });

  const url = `${await origin()}/api/stripe/webhook`;
  const existing = await stripe.webhookEndpoints.list({ limit: 100 });
  const result: Record<string, string> = {};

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
      // Stripe only returns the signing secret at creation: keep it in Supabase.
      const created = await stripe.webhookEndpoints.create({
        url,
        enabled_events: [...events],
        connect,
        description,
      });
      await rpc("save_webhook_secret", { p_name: `whsec_${name}`, p_value: created.secret });
      result[name] = `created ${created.id}`;
    }
  }
  return Response.json({ url, ...result });
}
