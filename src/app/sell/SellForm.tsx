"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { listingCreated } from "@/app/actions";
import { CloseIcon, PhotoIcon } from "@/components/icons";
import { CATEGORIES, PHOTO_BUCKET, supabase, type CategoryId } from "@/lib/supabase";
import { EMAIL_RE } from "@/lib/format";
import { shrinkImage } from "@/lib/image";

const SELLER = "mp:seller";

const field =
  "h-12 w-full rounded-xl border border-line bg-card px-3.5 text-[15px] outline-none transition placeholder:text-faint focus:border-ink/30 focus:ring-4 focus:ring-ink/5";

export default function SellForm() {
  const router = useRouter();
  const fileInput = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [price, setPrice] = useState("");
  const [category, setCategory] = useState<CategoryId | "">("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "uploading" | "saving">("idle");

  useEffect(() => {
    try {
      const me = JSON.parse(localStorage.getItem(SELLER) ?? "{}");
      if (me.name) setName(me.name);
      if (me.email) setEmail(me.email);
      if (me.location) setLocation(me.location);
    } catch {}
  }, []);

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview]);

  function pick(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return setError("Please choose an image file.");
    if (f.size > 15 * 1024 * 1024) return setError("That photo is over 15 MB.");
    setError(null);
    setFile(f);
    setPreview(URL.createObjectURL(f));
  }

  const isFree = category === "free";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!supabase) return setError("The marketplace isn't connected yet.");
    if (!file) return setError("Add a photo of your item.");
    if (title.trim().length < 3) return setError("Give your item a title (at least 3 characters).");
    const amount = isFree ? 0 : Number(price);
    if (!isFree && (price.trim() === "" || !Number.isFinite(amount) || amount < 0)) return setError("Add a price, or pick Free Stuff.");
    if (!category) return setError("Pick a category.");
    if (!description.trim()) return setError("Add a short description.");
    if (!EMAIL_RE.test(email.trim())) return setError("Add an email so buyers can reach you.");

    try {
      setStep("uploading");
      const blob = await shrinkImage(file);
      const ext = blob.type === "image/webp" ? "webp" : (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = `listings/${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(PHOTO_BUCKET).upload(path, blob, {
        contentType: blob.type || file.type,
        cacheControl: "31536000",
      });
      if (up.error) throw new Error("The photo didn't upload. Try a smaller one.");
      const imageUrl = supabase.storage.from(PHOTO_BUCKET).getPublicUrl(path).data.publicUrl;

      setStep("saving");
      const { data, error } = await supabase.rpc("create_listing", {
        p_title: title.trim(),
        p_description: description.trim(),
        p_price: amount,
        p_category: category,
        p_seller_email: email.trim(),
        p_image_url: imageUrl,
        p_seller_name: name.trim() || null,
        p_location: location.trim() || null,
      });
      if (error || !data) throw new Error("Couldn't save your listing. Please try again.");

      localStorage.setItem(`mp:manage:${data.id}`, data.manage_token);
      localStorage.setItem(SELLER, JSON.stringify({ name: name.trim(), email: email.trim(), location: location.trim() }));
      listingCreated(data.id, data.manage_token).catch(() => {});
      router.push(`/listing/${data.id}?created=1`);
    } catch (err) {
      setStep("idle");
      setError(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  const busy = step !== "idle";

  return (
    <form onSubmit={submit} className="mt-6 space-y-6" noValidate>
      <section>
        <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
        {preview ? (
          <div className="relative overflow-hidden rounded-3xl bg-[#ecebe7]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={preview} alt="Your photo" className="aspect-[4/3] w-full object-contain" />
            <div className="absolute right-3 top-3 flex gap-2">
              <button type="button" onClick={() => fileInput.current?.click()} className="h-9 rounded-full bg-card/90 px-4 text-[13px] font-medium shadow-sm backdrop-blur hover:bg-card">
                Change
              </button>
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => {
                  setFile(null);
                  setPreview(null);
                  if (fileInput.current) fileInput.current.value = "";
                }}
                className="grid size-9 place-items-center rounded-full bg-card/90 shadow-sm backdrop-blur hover:bg-card"
              >
                <CloseIcon className="size-4" />
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              pick(e.dataTransfer.files?.[0]);
            }}
            className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-3xl border-2 border-dashed border-line bg-card text-muted transition hover:border-ink/25 hover:text-ink sm:aspect-[16/9]"
          >
            <span className="grid size-12 place-items-center rounded-full bg-paper">
              <PhotoIcon className="size-6" />
            </span>
            <span className="text-[15px] font-medium text-ink">Add a photo</span>
            <span className="text-[13px]">Tap to choose, or drag one here</span>
          </button>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-faint">Item</h2>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" aria-label="Title" maxLength={80} className={field} />
        <div className="relative">
          <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-[15px] text-faint">$</span>
          <input
            value={isFree ? "0" : price}
            onChange={(e) => setPrice(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="Price"
            aria-label="Price in US dollars"
            inputMode="decimal"
            disabled={isFree}
            className={`${field} pl-7 disabled:text-faint`}
          />
        </div>
        <div>
          <p className="mb-2 text-[13.5px] text-muted">Category</p>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Category">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={category === c.id}
                onClick={() => setCategory(c.id)}
                className={`rounded-full border px-3.5 py-1.5 text-[13.5px] font-medium transition ${
                  category === c.id ? "border-ink bg-ink text-paper" : "border-line bg-card text-ink/75 hover:border-ink/25"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Description: condition, size, what's included, pickup details"
          aria-label="Description"
          rows={5}
          maxLength={2000}
          className="w-full resize-y rounded-xl border border-line bg-card px-3.5 py-3 text-[15px] outline-none transition placeholder:text-faint focus:border-ink/30 focus:ring-4 focus:ring-ink/5"
        />
        <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Location (optional), e.g. Palo Alto, CA" aria-label="Location" maxLength={60} className={field} />
      </section>

      <section className="space-y-3">
        <h2 className="text-[13px] font-semibold uppercase tracking-wide text-faint">You</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={40} autoComplete="name" className={field} />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your email" aria-label="Your email" type="email" autoComplete="email" className={field} />
        </div>
        <p className="text-[12.5px] text-faint">Your email stays private. Buyer messages are saved for you and sent to your inbox.</p>
      </section>

      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-[14px] text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="h-12 w-full rounded-full bg-ink text-[15px] font-medium text-paper transition hover:bg-ink/85 active:scale-[0.99] disabled:opacity-60"
      >
        {step === "uploading" ? "Uploading photo…" : step === "saving" ? "Publishing…" : "Publish listing"}
      </button>
    </form>
  );
}
