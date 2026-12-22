"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { sendMessage } from "@/app/actions";
import { ChatIcon, CheckIcon, CloseIcon } from "@/components/icons";

const QUICK = ["Is this still available?", "Is the price negotiable?", "When can I pick it up?"];
const ME = "mp:buyer";

export default function MessageSeller({
  listingId,
  sellerName,
  title,
  sold,
  secondary = false,
}: {
  listingId: string;
  sellerName: string;
  title: string;
  sold: boolean;
  secondary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState(`Hi ${sellerName.split(" ")[0]}, is this still available?`);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ emailed: boolean } | null>(null);
  const [pending, start] = useTransition();
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try {
      const me = JSON.parse(localStorage.getItem(ME) ?? "{}");
      if (me.name) setName(me.name);
      if (me.email) setEmail(me.email);
    } catch {}
  }, []);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => firstField.current?.focus(), 60);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      clearTimeout(t);
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [open]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    start(async () => {
      const res = await sendMessage({ listingId, name, email, body });
      if (!res.ok) return setError(res.error);
      try {
        localStorage.setItem(ME, JSON.stringify({ name: name.trim(), email: email.trim() }));
      } catch {}
      setSent({ emailed: res.emailed });
    });
  }

  if (sold) {
    return (
      <div className="rounded-2xl border border-line bg-card px-4 py-3.5 text-[14px] text-muted">
        This item has been sold.
      </div>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setSent(null);
          setOpen(true);
        }}
        className={`flex h-12 w-full items-center justify-center gap-2 rounded-full text-[15px] font-medium transition active:scale-[0.99] ${
          secondary ? "border border-line bg-card text-ink hover:border-ink/30" : "bg-ink text-paper hover:bg-ink/85"
        }`}
      >
        <ChatIcon className="size-[18px]" />
        Message Seller
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true" aria-labelledby="msg-title">
          <button type="button" aria-label="Close" className="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" onClick={() => setOpen(false)} />
          <div className="sheet relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-card p-5 shadow-2xl sm:rounded-3xl sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <h2 id="msg-title" className="text-lg font-semibold tracking-tight">
                  {sent ? "Message sent" : `Message ${sellerName}`}
                </h2>
                <p className="truncate text-[13px] text-muted">{title}</p>
              </div>
              <button type="button" onClick={() => setOpen(false)} className="grid size-8 shrink-0 place-items-center rounded-full bg-paper text-muted hover:text-ink" aria-label="Close">
                <CloseIcon className="size-4" />
              </button>
            </div>

            {sent ? (
              <div className="py-6 text-center">
                <span className="mx-auto grid size-12 place-items-center rounded-full bg-accent/10 text-accent">
                  <CheckIcon className="size-6" />
                </span>
                <p className="mt-4 text-[15px] font-medium">Sent to {sellerName}</p>
                <p className="mx-auto mt-1 max-w-xs text-[13.5px] text-muted">
                  {sent.emailed
                    ? `We emailed them your message. They'll reply to ${email.trim()}.`
                    : `Your message is saved. ${sellerName} will reply to ${email.trim()}.`}
                </p>
                <button type="button" onClick={() => setOpen(false)} className="mt-6 h-11 rounded-full border border-line px-6 text-sm font-medium hover:border-ink/30">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={submit} className="mt-5 space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  {QUICK.map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => setBody(q)}
                      className="rounded-full border border-line px-3 py-1 text-[12.5px] text-ink/75 hover:border-ink/30 hover:text-ink"
                    >
                      {q}
                    </button>
                  ))}
                </div>
                <textarea
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={4}
                  maxLength={1000}
                  required
                  aria-label="Message"
                  className="w-full resize-none rounded-2xl border border-line bg-paper/60 px-4 py-3 text-[15px] outline-none focus:border-ink/30 focus:bg-card"
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    ref={firstField}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Your name"
                    aria-label="Your name"
                    maxLength={60}
                    required
                    autoComplete="name"
                    className="h-11 rounded-xl border border-line bg-paper/60 px-3.5 text-[15px] outline-none focus:border-ink/30 focus:bg-card"
                  />
                  <input
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Your email"
                    aria-label="Your email"
                    type="email"
                    required
                    autoComplete="email"
                    className="h-11 rounded-xl border border-line bg-paper/60 px-3.5 text-[15px] outline-none focus:border-ink/30 focus:bg-card"
                  />
                </div>
                {error && <p className="text-[13px] text-red-700">{error}</p>}
                <button
                  type="submit"
                  disabled={pending}
                  className="h-12 w-full rounded-full bg-ink text-[15px] font-medium text-paper transition hover:bg-ink/85 disabled:opacity-60"
                >
                  {pending ? "Sending…" : "Send message"}
                </button>
                <p className="text-center text-[12px] text-faint">The seller sees your name and email so they can reply.</p>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
