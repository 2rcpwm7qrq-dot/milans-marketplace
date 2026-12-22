"use client";

import { useFormStatus } from "react-dom";

export default function SubmitButton({
  children,
  pendingLabel,
  className = "",
  small = false,
}: {
  children: React.ReactNode;
  pendingLabel: string;
  className?: string;
  small?: boolean;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={`flex items-center justify-center gap-2 rounded-full font-medium transition active:scale-[0.99] disabled:opacity-70 ${
        small ? "" : "h-12 w-full text-[15px]"
      } ${className}`}
    >
      {pending ? pendingLabel : children}
    </button>
  );
}
