import { connectStripe, openStripeDashboard, refundOrder, sellerPayments } from "@/app/payments";
import { CheckIcon } from "@/components/icons";
import SubmitButton from "./SubmitButton";

const money = (cents: number, currency: string) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: currency.toUpperCase() }).format(cents / 100);

function StripeMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <rect width="24" height="24" rx="6" fill="#635BFF" />
      <path
        fill="#fff"
        d="M11.2 9.6c0-.6.5-.9 1.3-.9 1.2 0 2.6.4 3.8 1V6.2a10 10 0 0 0-3.8-.7c-3.1 0-5.2 1.6-5.2 4.3 0 4.2 5.8 3.5 5.8 5.3 0 .7-.6.9-1.4.9-1.3 0-2.9-.5-4.2-1.2v3.5c1.4.6 2.8.9 4.2.9 3.2 0 5.4-1.6 5.4-4.3 0-4.5-5.9-3.7-5.9-5.4Z"
      />
    </svg>
  );
}

export default async function Payments({ id, token }: { id: string; token: string }) {
  const res = await sellerPayments(id, token);
  if (!res.ok || !res.configured) return null;
  const { seller } = res;
  const hidden = (
    <>
      <input type="hidden" name="listing" value={id} />
      <input type="hidden" name="key" value={token} />
    </>
  );

  if (!seller.stripe_account_id || !seller.charges_enabled) {
    const started = !!seller.stripe_account_id;
    return (
      <section className="rise mb-6 rounded-3xl border border-line bg-card p-5">
        <div className="flex items-start gap-3">
          <StripeMark className="size-9 shrink-0" />
          <div>
            <h2 className="text-[16px] font-semibold">{started ? "Finish setting up payments" : "Get paid with Stripe"}</h2>
            <p className="mt-0.5 text-[13.5px] leading-relaxed text-muted">
              {started
                ? "Stripe still needs a few details before buyers can pay you. It takes about two minutes."
                : "Connect a Stripe account so buyers can pay by card with Buy Now. Money goes straight to you, minus a 10% marketplace fee."}
            </p>
          </div>
        </div>
        <form action={connectStripe} className="mt-4">
          {hidden}
          <SubmitButton pendingLabel="Opening Stripe…" className="bg-[#635BFF] text-white hover:bg-[#5249e8]">
            {started ? "Continue Stripe setup" : "Connect with Stripe"}
          </SubmitButton>
        </form>
        <p className="mt-2.5 text-center text-[12px] text-faint">
          This covers every listing under {seller.email}. Test mode: use Stripe&apos;s test data.
        </p>
      </section>
    );
  }

  const kept = seller.orders.filter((o) => o.status === "paid");
  const earned = kept.reduce((n, o) => n + o.amount_total - o.platform_fee, 0);
  const currency = seller.orders[0]?.currency ?? "usd";
  return (
    <section className="rise mb-6 rounded-3xl border border-line bg-card p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <StripeMark className="size-9 shrink-0" />
          <div>
            <h2 className="flex items-center gap-1.5 text-[16px] font-semibold">
              Payments on
              <span className="grid size-4 place-items-center rounded-full bg-accent text-white">
                <CheckIcon className="size-3" />
              </span>
            </h2>
            <p className="text-[13px] text-muted">Buyers can pay by card. Payouts go to your Stripe account.</p>
          </div>
        </div>
        <form action={openStripeDashboard} className="shrink-0">
          {hidden}
          <SubmitButton pendingLabel="Opening…" className="h-9 border border-line bg-card px-4 text-[13px] text-ink hover:border-ink/30" small>
            Stripe dashboard
          </SubmitButton>
        </form>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-paper px-4 py-3">
          <dt className="text-[12px] text-faint">Sales</dt>
          <dd className="text-[18px] font-semibold">{kept.length}</dd>
        </div>
        <div className="rounded-2xl bg-paper px-4 py-3">
          <dt className="text-[12px] text-faint">You earned</dt>
          <dd className="text-[18px] font-semibold">{money(earned, currency)}</dd>
        </div>
      </dl>

      {seller.orders.length > 0 && (
        <ul className="mt-4 divide-y divide-line border-t border-line">
          {seller.orders.slice(0, 5).map((o) => (
            <li key={o.id} className="flex items-baseline justify-between gap-3 py-2.5 text-[13.5px]">
              <span className="min-w-0 truncate">
                {o.listing_title}
                <span className="text-faint"> · {o.buyer_name || o.buyer_email || "Buyer"}</span>
              </span>
              <span className="flex shrink-0 items-center gap-3 text-right">
                <span>
                  <span className={`font-medium ${o.status === "paid" ? "" : "text-faint line-through"}`}>
                    {money(o.amount_total - o.platform_fee, o.currency)}
                  </span>
                  <span className="block text-[11.5px] text-faint">
                    {o.status === "paid" && <>of {money(o.amount_total, o.currency)}, fee {money(o.platform_fee, o.currency)}</>}
                    {o.status === "refund_pending" && "Refund on its way"}
                    {o.status === "refunded" && "Refunded to buyer"}
                    {o.status === "disputed" && "Buyer disputed this payment"}
                  </span>
                </span>
                {o.status === "paid" && (
                  <form action={refundOrder}>
                    {hidden}
                    <input type="hidden" name="order" value={o.id} />
                    <SubmitButton pendingLabel="…" small className="h-8 border border-line px-3 text-[12px] text-ink hover:border-ink/30">
                      Refund
                    </SubmitButton>
                  </form>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
