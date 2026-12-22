import type { Metadata } from "next";
import Link from "next/link";
import Header from "@/components/Header";
import { BackIcon } from "@/components/icons";
import SellForm from "./SellForm";

export const metadata: Metadata = { title: "Create listing" };

export default function SellPage() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <Link href="/" className="mb-4 inline-flex items-center gap-1 text-sm text-muted hover:text-ink">
          <BackIcon className="size-4" />
          Marketplace
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight sm:text-[28px]">Create listing</h1>
        <p className="mt-1 text-[14px] text-muted">No account needed. Buyers message you and you reply by email.</p>
        <SellForm />
      </main>
    </>
  );
}
