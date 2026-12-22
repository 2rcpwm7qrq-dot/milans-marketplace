import Link from "next/link";
import Header from "@/components/Header";
import { GridIcon, ListIcon } from "@/components/icons";
import { ListingCard, ListingRow } from "@/components/ListingCard";
import { CATEGORIES, LISTING_COLUMNS, categoryLabel, isCategory, supabase, withBuyable, type Listing } from "@/lib/supabase";
import { cleanQuery } from "@/lib/format";

export const dynamic = "force-dynamic";

type Params = { category?: string; q?: string; view?: string; buy?: string };

function href(p: Params) {
  const s = new URLSearchParams();
  if (p.category) s.set("category", p.category);
  if (p.q) s.set("q", p.q);
  if (p.view === "list") s.set("view", "list");
  if (p.buy === "1") s.set("buy", "1");
  const qs = s.toString();
  return qs ? `/?${qs}` : "/";
}

export default async function Home({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const category = isCategory(sp.category) ? sp.category : undefined;
  const q = cleanQuery(sp.q);
  const view = sp.view === "list" ? "list" : "grid";
  const buyOnly = sp.buy === "1";

  let listings: Listing[] = [];
  let failed = !supabase;
  if (supabase) {
    const run = (columns: string) => {
      let query = supabase!.from("listings").select(columns).order("created_at", { ascending: false }).limit(200);
      if (category) query = query.eq("category", category);
      if (q) {
        const like = `%${q}%`;
        query = query.or(`title.ilike.${like},description.ilike.${like},location.ilike.${like}`);
      }
      return query;
    };
    const { data, error } = await run(LISTING_COLUMNS);
    failed = !!error;
    listings = await withBuyable((data as unknown as Listing[] | null) ?? []);
    // Items you can pay for right now come first; "Buy now" shows only those.
    listings.sort((a, b) => Number(!!b.can_buy && b.status !== "sold") - Number(!!a.can_buy && a.status !== "sold"));
    if (buyOnly) listings = listings.filter((l) => l.can_buy);
  }

  const heading = q
    ? `Results for “${q}”`
    : buyOnly
      ? "Buy now with card"
      : category
        ? categoryLabel(category)
        : "Today's picks";
  const tabs = [{ id: undefined, label: "All" }, ...CATEGORIES];

  return (
    <>
      <Header q={q} category={category} view={view} />
      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <nav aria-label="Categories" className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 pt-4 sm:-mx-6 sm:px-6">
          <Link
            href={href({ category, q, view, buy: buyOnly ? undefined : "1" })}
            aria-current={buyOnly ? "page" : undefined}
            className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition ${
              buyOnly ? "border-[#635BFF] bg-[#635BFF] text-white" : "border-[#635BFF]/30 bg-card text-[#635BFF] hover:border-[#635BFF]/60"
            }`}
          >
            Buy now
          </Link>
          {tabs.map((t) => {
            const active = t.id === category && !buyOnly;
            return (
              <Link
                key={t.label}
                href={href({ category: t.id, q, view })}
                aria-current={active ? "page" : undefined}
                className={`shrink-0 rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition ${
                  active
                    ? "border-ink bg-ink text-paper"
                    : "border-line bg-card text-ink/75 hover:border-ink/25 hover:text-ink"
                }`}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-end justify-between gap-4 pb-4 pt-6">
          <div className="min-w-0">
            <h1 className="truncate text-xl font-semibold tracking-tight sm:text-2xl">{heading}</h1>
            <p className="mt-0.5 text-[13px] text-faint">
              {listings.length} {listings.length === 1 ? "listing" : "listings"}
              {q && (
                <>
                  {" · "}
                  <Link href={href({ category, view })} className="underline-offset-2 hover:text-ink hover:underline">
                    Clear search
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="flex shrink-0 rounded-full border border-line bg-card p-0.5" role="group" aria-label="Layout">
            {(["grid", "list"] as const).map((v) => (
              <Link
                key={v}
                href={href({ category, q, view: v })}
                aria-label={v === "grid" ? "Grid view" : "List view"}
                aria-pressed={view === v}
                className={`grid size-8 place-items-center rounded-full transition ${
                  view === v ? "bg-ink text-paper" : "text-muted hover:text-ink"
                }`}
              >
                {v === "grid" ? <GridIcon className="size-[17px]" /> : <ListIcon className="size-[17px]" />}
              </Link>
            ))}
          </div>
        </div>

        {failed ? (
          <Empty title="The marketplace couldn't load" body="Please refresh in a moment." />
        ) : listings.length === 0 ? (
          <Empty
            title={q ? `Nothing matches “${q}”` : `Nothing in ${category ? categoryLabel(category) : "the marketplace"} yet`}
            body={q ? "Try another word, or browse all categories." : "Be the first to list something here."}
          />
        ) : view === "grid" ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 lg:grid-cols-4">
            {listings.map((l, i) => (
              <ListingCard key={l.id} listing={l} index={i} />
            ))}
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl flex-col gap-3">
            {listings.map((l, i) => (
              <ListingRow key={l.id} listing={l} index={i} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}

function Empty({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-3xl border border-dashed border-line bg-card/60 px-6 py-16 text-center">
      <p className="text-[15px] font-medium">{title}</p>
      <p className="mt-1 text-sm text-muted">{body}</p>
      <Link href="/sell" className="mt-5 inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-medium text-paper hover:bg-ink/85">
        Sell something
      </Link>
    </div>
  );
}
