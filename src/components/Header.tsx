import Form from "next/form";
import Link from "next/link";
import { PlusIcon, SearchIcon } from "./icons";

export default function Header({ q, category, view }: { q?: string; category?: string; view?: string }) {
  return (
    <header className="sticky top-0 z-30 border-b border-line bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="Marketplace home">
          <span className="grid size-8 place-items-center rounded-[10px] bg-ink text-paper">
            <svg viewBox="0 0 24 24" className="size-[18px]" fill="currentColor" aria-hidden>
              <path d="M6 9h12l-1 7.8a2 2 0 0 1-2 1.7H9a2 2 0 0 1-2-1.7Z" />
              <path d="M9 9V8a3 3 0 0 1 6 0v1" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </span>
          <span className="hidden text-[15px] font-semibold tracking-tight sm:block">Marketplace</span>
        </Link>

        <Form action="/" className="relative min-w-0 flex-1" role="search">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-faint" />
          <input
            name="q"
            defaultValue={q}
            placeholder="Search Marketplace"
            aria-label="Search listings"
            className="h-10 w-full rounded-full border border-line bg-card pl-10 pr-4 text-[15px] outline-none transition placeholder:text-faint focus:border-ink/30 focus:ring-4 focus:ring-ink/5"
          />
          {category && <input type="hidden" name="category" value={category} />}
          {view === "list" && <input type="hidden" name="view" value="list" />}
        </Form>

        <Link
          href="/sell"
          className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-ink px-4 text-sm font-medium text-paper transition hover:bg-ink/85 active:scale-[0.98]"
        >
          <PlusIcon className="size-4" />
          <span>Sell</span>
        </Link>
      </div>
    </header>
  );
}
