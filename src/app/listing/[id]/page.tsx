import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Header from "@/components/Header";
import { BackIcon, PinIcon } from "@/components/icons";
import { LISTING_COLUMNS, categoryLabel, supabase, type Listing } from "@/lib/supabase";
import { formatPrice, timeAgo } from "@/lib/format";
import MessageSeller from "./MessageSeller";
import CreatedBanner from "./CreatedBanner";
import BuyNow from "./BuyNow";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

async function getListing(id: string): Promise<Listing | null> {
  if (!supabase || !UUID.test(id)) return null;
  const { data, error } = await supabase.from("listings").select(LISTING_COLUMNS).eq("id", id).maybeSingle();
  if (error) {
    // Payments not migrated yet: fall back to the Test 3 columns.
    const { data: plain } = await supabase
      .from("listings")
      .select(LISTING_COLUMNS.replace(",can_buy", ""))
      .eq("id", id)
      .maybeSingle();
    return (plain as Listing | null) ?? null;
  }
  return (data as Listing | null) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const listing = await getListing((await params).id);
  if (!listing) return { title: "Listing not found" };
  return {
    title: `${listing.title} · ${formatPrice(listing.price)}`,
    description: listing.description.slice(0, 160),
    openGraph: { images: [listing.image_url] },
  };
}

const PAY_NOTICES: Record<string, string> = {
  cancelled: "Checkout cancelled. You weren't charged.",
  seller: "This seller can't take card payments yet. Message them instead.",
  sold: "Someone just bought this item.",
  free: "Free items can't be bought online. Message the seller instead.",
  off: "Online payments aren't switched on right now.",
};

function LockIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 0 1 8 0v4" />
    </svg>
  );
}

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "S";
}

export default async function ListingPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ created?: string; pay?: string }>;
}) {
  const { id } = await params;
  const { created, pay } = await searchParams;
  const listing = await getListing(id);
  if (!listing) notFound();
  const sold = listing.status === "sold";
  const canBuy = !!listing.can_buy && !sold;
  const notice = pay ? PAY_NOTICES[pay] : undefined;

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 pt-4 sm:px-6 sm:pt-6">
        {created && <CreatedBanner id={listing.id} />}
        <Link href={`/?category=${listing.category}`} className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <BackIcon className="size-4" />
          {categoryLabel(listing.category)}
        </Link>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-10">
          <div className="relative overflow-hidden rounded-3xl bg-[#ecebe7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={listing.image_url}
              alt={listing.title}
              className={`mx-auto aspect-[4/3] w-full object-contain ${sold ? "opacity-60 grayscale" : ""}`}
            />
            {sold && (
              <span className="absolute left-4 top-4 rounded-full bg-ink/85 px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-paper">
                Sold
              </span>
            )}
          </div>

          <div className="lg:sticky lg:top-24 lg:self-start">
            <h1 className="text-2xl font-semibold leading-tight tracking-tight sm:text-[28px]">{listing.title}</h1>
            <p className="mt-2 text-xl font-semibold sm:text-2xl">{formatPrice(listing.price)}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-[13.5px] text-muted">
              <span>Listed {timeAgo(listing.created_at)}</span>
              {listing.location && (
                <>
                  <span aria-hidden>·</span>
                  <span className="inline-flex items-center gap-1">
                    <PinIcon className="size-3.5" />
                    {listing.location}
                  </span>
                </>
              )}
            </p>

            {notice && !sold && (
              <p className="mt-4 rounded-2xl border border-line bg-card px-4 py-3 text-[13.5px] text-muted">{notice}</p>
            )}

            <div className="mt-5 space-y-2.5">
              {canBuy && <BuyNow listingId={listing.id} label={`Buy Now · ${formatPrice(listing.price)}`} />}
              <MessageSeller
                listingId={listing.id}
                sellerName={listing.seller_name}
                title={listing.title}
                sold={sold}
                secondary={canBuy}
              />
              {canBuy ? (
                <p className="flex items-center justify-center gap-1.5 pt-1 text-[12.5px] text-faint">
                  <LockIcon className="size-3.5" />
                  Secure checkout with Stripe · paid straight to the seller
                </p>
              ) : (
                !sold && (
                  <p className="pt-1 text-center text-[12.5px] text-faint">
                    {Number(listing.price) > 0
                      ? `${listing.seller_name.split(" ")[0]} hasn't set up payments yet. Message them to buy.`
                      : "Free item: message the seller to pick it up."}
                  </p>
                )
              )}
            </div>

            <section className="mt-7 border-t border-line pt-6">
              <h2 className="text-[15px] font-semibold">Details</h2>
              <dl className="mt-3 grid grid-cols-[110px_1fr] gap-y-2 text-[14px]">
                <dt className="text-muted">Category</dt>
                <dd>
                  <Link href={`/?category=${listing.category}`} className="hover:underline">
                    {categoryLabel(listing.category)}
                  </Link>
                </dd>
                <dt className="text-muted">Status</dt>
                <dd>{sold ? "Sold" : "Available"}</dd>
              </dl>
              <p className="mt-4 whitespace-pre-line text-[15px] leading-relaxed text-ink/85">{listing.description}</p>
            </section>

            <section className="mt-7 border-t border-line pt-6">
              <h2 className="text-[15px] font-semibold">Seller</h2>
              <div className="mt-3 flex items-center gap-3">
                <span className="grid size-11 place-items-center rounded-full bg-ink text-sm font-semibold text-paper">
                  {initials(listing.seller_name)}
                </span>
                <div>
                  <p className="text-[15px] font-medium">{listing.seller_name}</p>
                  <p className="text-[13px] text-faint">Replies by email</p>
                </div>
              </div>
            </section>
          </div>
        </div>
      </main>
    </>
  );
}
