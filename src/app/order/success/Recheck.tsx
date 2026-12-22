"use client";

import { useEffect } from "react";

// Reloads the page every 1.5 s while the webhook confirms the payment.
export default function Recheck({ tries }: { tries: number }) {
  useEffect(() => {
    if (tries > 20) return;
    const id = setTimeout(() => {
      const u = new URL(location.href);
      u.searchParams.set("t", String(tries + 1));
      location.replace(u.toString());
    }, 1500);
    return () => clearTimeout(id);
  }, [tries]);
  return null;
}
