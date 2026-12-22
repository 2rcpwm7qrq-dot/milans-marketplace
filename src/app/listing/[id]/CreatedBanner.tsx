"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckIcon } from "@/components/icons";

export default function CreatedBanner({ id }: { id: string }) {
  const [token, setToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setToken(localStorage.getItem(`mp:manage:${id}`));
  }, [id]);

  if (!token) return null;
  const path = `/manage/${id}?key=${token}`;

  return (
    <div className="rise mb-5 flex flex-col gap-3 rounded-2xl border border-accent/20 bg-accent/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-accent text-white">
          <CheckIcon className="size-4" />
        </span>
        <div>
          <p className="text-[15px] font-medium">Your listing is live</p>
          <p className="text-[13.5px] text-muted">Keep your private seller link to read messages, connect Stripe to get paid, or mark it sold.</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={async () => {
            await navigator.clipboard.writeText(location.origin + path).catch(() => {});
            setCopied(true);
          }}
          className="h-9 rounded-full border border-line bg-card px-4 text-[13px] font-medium hover:border-ink/30"
        >
          {copied ? "Copied" : "Copy link"}
        </button>
        <Link href={path} className="grid h-9 place-items-center rounded-full bg-ink px-4 text-[13px] font-medium text-paper hover:bg-ink/85">
          Seller inbox
        </Link>
      </div>
    </div>
  );
}
