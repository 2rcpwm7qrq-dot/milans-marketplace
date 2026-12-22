import Link from "next/link";
import Header from "@/components/Header";

export default function NotFound() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-md px-4 pt-24 text-center">
        <p className="text-[15px] font-medium">This listing isn&apos;t here any more</p>
        <p className="mt-1 text-sm text-muted">It may have been sold or removed.</p>
        <Link href="/" className="mt-6 inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-medium text-paper">
          Back to Marketplace
        </Link>
      </main>
    </>
  );
}
