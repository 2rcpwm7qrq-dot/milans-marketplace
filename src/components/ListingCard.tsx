import Link from "next/link";
import { categoryLabel, type Listing } from "@/lib/supabase";
import { formatPrice, timeAgo } from "@/lib/format";

function BuyBadge() {
  return (
    <span className="absolute bottom-2 left-2 rounded-full bg-[#635BFF] px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm">
      Buy now
    </span>
  );
}

function SoldBadge() {
  return (
    <span className="absolute left-2 top-2 rounded-full bg-ink/85 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide text-paper backdrop-blur">
      Sold
    </span>
  );
}

export function ListingCard({ listing, index = 0 }: { listing: Listing; index?: number }) {
  const sold = listing.status === "sold";
  return (
    <Link
      href={`/listing/${listing.id}`}
      className="rise group block"
      style={{ animationDelay: `${Math.min(index, 12) * 35}ms` }}
    >
      <div className="relative aspect-square overflow-hidden rounded-2xl bg-line">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={listing.image_url}
          alt={listing.title}
          loading={index < 8 ? "eager" : "lazy"}
          className={`size-full object-cover transition duration-500 ease-out group-hover:scale-[1.03] ${sold ? "opacity-60 grayscale" : ""}`}
        />
        {sold && <SoldBadge />}
        {!sold && listing.can_buy && <BuyBadge />}
      </div>
      <div className="px-0.5 pt-2.5">
        <p className="text-[15px] font-semibold leading-tight">{formatPrice(listing.price)}</p>
        <p className="mt-0.5 line-clamp-2 text-[14px] leading-snug text-ink/85">{listing.title}</p>
        <p className="mt-1 truncate text-[12.5px] text-faint">
          {listing.location ? `${listing.location} · ` : ""}
          {timeAgo(listing.created_at)}
        </p>
      </div>
    </Link>
  );
}

export function ListingRow({ listing, index = 0 }: { listing: Listing; index?: number }) {
  const sold = listing.status === "sold";
  return (
    <Link
      href={`/listing/${listing.id}`}
      className="rise group flex gap-4 rounded-2xl border border-line bg-card p-3 transition hover:border-ink/15 hover:shadow-[0_6px_24px_-12px_rgba(0,0,0,0.18)]"
      style={{ animationDelay: `${Math.min(index, 12) * 30}ms` }}
    >
      <div className="relative size-24 shrink-0 overflow-hidden rounded-xl bg-line sm:size-32">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={listing.image_url}
          alt={listing.title}
          loading={index < 6 ? "eager" : "lazy"}
          className={`size-full object-cover ${sold ? "opacity-60 grayscale" : ""}`}
        />
        {sold && <SoldBadge />}
        {!sold && listing.can_buy && <BuyBadge />}
      </div>
      <div className="min-w-0 flex-1 py-0.5">
        <div className="flex items-baseline justify-between gap-3">
          <p className="truncate text-[15px] font-medium">{listing.title}</p>
          <p className="shrink-0 text-[15px] font-semibold">{formatPrice(listing.price)}</p>
        </div>
        <p className="mt-1 line-clamp-2 text-[13.5px] leading-snug text-muted">{listing.description}</p>
        <p className="mt-2 truncate text-[12.5px] text-faint">
          {categoryLabel(listing.category)}
          {listing.location ? ` · ${listing.location}` : ""} · {timeAgo(listing.created_at)}
        </p>
      </div>
    </Link>
  );
}
