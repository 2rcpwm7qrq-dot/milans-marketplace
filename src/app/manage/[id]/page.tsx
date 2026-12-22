import type { Metadata } from "next";
import Header from "@/components/Header";
import Inbox from "./Inbox";
import Payments from "./Payments";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Seller inbox", robots: { index: false } };

export default async function ManagePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ key?: string }>;
}) {
  const { id } = await params;
  const { key } = await searchParams;
  return (
    <>
      <Header />
      <main className="mx-auto max-w-2xl px-4 pt-6 sm:px-6">
        <Payments id={id} token={key ?? ""} />
        <Inbox id={id} token={key ?? ""} />
      </main>
    </>
  );
}
