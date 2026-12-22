"use client";

import { useFormStatus } from "react-dom";
import { buyNow } from "@/app/payments";

function Button({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-ink text-[15px] font-medium text-paper transition hover:bg-ink/85 active:scale-[0.99] disabled:opacity-70"
    >
      {pending ? (
        <>
          <span className="size-4 animate-spin rounded-full border-2 border-paper/40 border-t-paper" />
          Opening checkout…
        </>
      ) : (
        label
      )}
    </button>
  );
}

export default function BuyNow({ listingId, label }: { listingId: string; label: string }) {
  return (
    <form action={buyNow}>
      <input type="hidden" name="listing" value={listingId} />
      <Button label={label} />
    </form>
  );
}
