import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import { CheckIcon } from "@/components/icons";
import { completeFromSession, paymentsReady, rpc, stripe } from "@/lib/stripe";
import Recheck from "./Recheck";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order confirmed", robots: { index: false } };

type Order = {
  id: string;
  listing_id: string | null;
  listing_title: string;
  amount_total: number;
  platform_fee: number;
  currency: string;
  buyer_email: string | null;
  status: "pending" | "paid" | "expired";
  paid_at: string | null;
  image_url: string | null;
  seller_name: string | null;
};

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-lg px-4 pt-8 sm:px-6 sm:pt-12">{children}</main>
    </>
  );
}

export default async function SuccessPage({
  searchParams,
}: {
  searchParams: Promise<{ session_id?: string; t?: string }>;
}) {
  const { session_id, t } = await searchParams;
  const tries = Number(t ?? 0) || 0;
  if (!paymentsReady() || !session_id?.startsWith("cs_")) {
    return (
      <Shell>
        <p className="rounded-2xl border border-line bg-card px-5 py-8 text-center text-[15px] text-muted">We couldn&apos;t find that order.</p>
      </Shell>
    );
  }

  const session = await stripe!.checkout.sessions.retrieve(session_id).catch(() => null);
  let order = await rpc<Order | null>("order_by_session", { p_session: session_id }).catch(() => null);
  if (!session || !order) {
    return (
      <Shell>
        <p className="rounded-2xl border border-line bg-card px-5 py-8 text-center text-[15px] text-muted">We couldn&apos;t find that order.</p>
      </Shell>
    );
  }

  const paidAtStripe = session.payment_status === "paid";
  // The webhook normally confirms the order within a second or two. If it
  // still hasn't after ~10 s, confirm from the session itself so the buyer
  // never waits on a slow webhook.
  if (paidAtStripe && order.status !== "paid" && tries >= 6) {
    await completeFromSession(session).catch(() => null);
    order = (await rpc<Order | null>("order_by_session", { p_session: session_id }).catch(() => null)) ?? order;
  }

  if (order.status !== "paid") {
    return (
      <Shell>
        <div className="rise rounded-3xl border border-line bg-card p-6 text-center">
          <span className="mx-auto block size-10 animate-spin rounded-full border-2 border-line border-t-ink" />
          <p className="mt-4 text-[17px] font-semibold">Confirming your payment…</p>
          <p className="mt-1 text-[14px] text-muted">Waiting for Stripe to confirm. This takes a few seconds.</p>
          {paidAtStripe || tries < 6 ? <Recheck tries={tries} /> : null}
        </div>
      </Shell>
    );
  }

  const sellerGets = order.amount_total - order.platform_fee;
  return (
    <Shell>
      <div className="rise">
        <span className="mx-auto grid size-14 place-items-center rounded-full bg-accent text-white">
          <CheckIcon className="size-7" />
        </span>
        <h1 className="mt-4 text-center text-2xl font-semibold tracking-tight">Payment successful</h1>
        <p className="mt-1 text-center text-[15px] text-muted">
          Your order is confirmed{order.buyer_email ? <> for {order.buyer_email}</> : null}. The item is now marked Sold.
        </p>

        <div className="mt-6 rounded-3xl border border-line bg-card p-4">
          <div className="flex gap-4">
            {order.image_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={order.image_url} alt="" className="size-20 shrink-0 rounded-2xl object-cover" />
            )}
            <div className="min-w-0 flex-1 py-1">
              <p className="truncate text-[15px] font-medium">{order.listing_title}</p>
              {order.seller_name && <p className="text-[13px] text-muted">Sold by {order.seller_name}</p>}
              <p className="mt-1 text-[15px] font-semibold">{money(order.amount_total, order.currency)}</p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-[1fr_auto] gap-y-1.5 border-t border-line pt-4 text-[13.5px]">
            <dt className="text-muted">You paid</dt>
            <dd className="text-right font-medium">{money(order.amount_total, order.currency)}</dd>
            <dt className="text-muted">Seller receives</dt>
            <dd className="text-right">{money(sellerGets, order.currency)}</dd>
            <dt className="text-muted">Marketplace fee</dt>
            <dd className="text-right">{money(order.platform_fee, order.currency)}</dd>
            <dt className="text-muted">Order</dt>
            <dd className="text-right font-mono text-[12px] text-faint">{order.id.slice(0, 8)}</dd>
          </dl>
        </div>

        <div className="mt-5 flex gap-2">
          {order.listing_id && (
            <Link href={`/listing/${order.listing_id}`} className="grid h-11 flex-1 place-items-center rounded-full border border-line bg-card text-[14px] font-medium hover:border-ink/30">
              View listing
            </Link>
          )}
          <Link href="/" className="grid h-11 flex-1 place-items-center rounded-full bg-ink text-[14px] font-medium text-paper hover:bg-ink/85">
            Keep browsing
          </Link>
        </div>
        <p className="mt-4 text-center text-[12.5px] text-faint">
          Stripe test mode: no real money moved, and Stripe doesn&apos;t email receipts for test payments.
        </p>
      </div>
    </Shell>
  );
}
