"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { formatPrice, timeAgo } from "@/lib/format";

type Msg = { id: string; buyer_name: string; buyer_email: string; body: string; created_at: string };
type Data = {
  listing: { id: string; title: string; price: number; status: "active" | "sold"; image_url: string; seller_email: string };
  messages: Msg[];
};

export default function Inbox({ id, token }: { id: string; token: string }) {
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return setError("The marketplace isn't connected yet.");
    const { data, error } = await supabase.rpc("seller_inbox", { p_listing: id, p_token: token });
    if (error || !data) return setError("This seller link isn't valid. Use the link from your email or from right after you listed.");
    setData(data as Data);
    try {
      localStorage.setItem(`mp:manage:${id}`, token);
    } catch {}
  }, [id, token]);

  useEffect(() => {
    load();
  }, [load]);

  async function setStatus(status: "active" | "sold") {
    if (!supabase) return;
    setBusy(true);
    await supabase.rpc("set_listing_status", { p_listing: id, p_token: token, p_status: status });
    await load();
    setBusy(false);
  }

  async function remove() {
    if (!supabase || !confirm("Remove this listing? Buyers won't see it any more.")) return;
    setBusy(true);
    const { error } = await supabase.rpc("delete_listing", { p_listing: id, p_token: token });
    if (error) {
      setBusy(false);
      return setError("Couldn't remove it. Please try again.");
    }
    localStorage.removeItem(`mp:manage:${id}`);
    router.push("/");
  }

  if (error) {
    return <p className="rounded-2xl border border-line bg-card px-5 py-8 text-center text-[15px] text-muted">{error}</p>;
  }
  if (!data) {
    return <div className="h-40 animate-pulse rounded-3xl bg-line/60" />;
  }

  const { listing, messages } = data;
  const sold = listing.status === "sold";

  return (
    <div className="rise">
      <p className="text-[13px] font-semibold uppercase tracking-wide text-faint">Seller inbox</p>
      <div className="mt-3 flex gap-4 rounded-3xl border border-line bg-card p-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={listing.image_url} alt="" className="size-20 shrink-0 rounded-2xl object-cover" />
        <div className="min-w-0 flex-1 py-1">
          <Link href={`/listing/${listing.id}`} className="block truncate text-[15px] font-medium hover:underline">
            {listing.title}
          </Link>
          <p className="text-[15px] font-semibold">{formatPrice(listing.price)}</p>
          <p className="mt-0.5 text-[12.5px] text-faint">{sold ? "Marked as sold" : "Active"} · messages go to {listing.seller_email}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => setStatus(sold ? "active" : "sold")}
          className="h-10 flex-1 rounded-full bg-ink text-[14px] font-medium text-paper hover:bg-ink/85 disabled:opacity-60"
        >
          {sold ? "Mark as available" : "Mark as sold"}
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={remove}
          className="h-10 rounded-full border border-line bg-card px-5 text-[14px] font-medium text-red-700 hover:border-red-200 disabled:opacity-60"
        >
          Remove
        </button>
      </div>

      <h2 className="mt-8 text-[15px] font-semibold">
        Messages <span className="font-normal text-faint">{messages.length}</span>
      </h2>
      {messages.length === 0 ? (
        <p className="mt-3 rounded-2xl border border-dashed border-line px-5 py-8 text-center text-[14px] text-muted">
          No messages yet. They&apos;ll show up here.
        </p>
      ) : (
        <ul className="mt-3 space-y-3">
          {messages.map((m) => (
            <li key={m.id} className="rounded-2xl border border-line bg-card p-4">
              <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-[14.5px] font-medium">{m.buyer_name}</p>
                <p className="shrink-0 text-[12px] text-faint">{timeAgo(m.created_at)}</p>
              </div>
              <p className="mt-1.5 whitespace-pre-line text-[14.5px] leading-relaxed text-ink/85">{m.body}</p>
              <a
                href={`mailto:${m.buyer_email}?subject=${encodeURIComponent(`Re: ${listing.title}`)}`}
                className="mt-3 inline-flex h-8 items-center rounded-full border border-line px-3.5 text-[13px] font-medium hover:border-ink/30"
              >
                Reply to {m.buyer_email}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
