import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const supabase: SupabaseClient | null =
  url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;

export const PHOTO_BUCKET = "listing-photos";

// Columns visitors may read. Seller email and manage token stay private.
// can_buy is a computed column (supabase/stripe.sql).
export const LISTING_COLUMNS =
  "id,title,description,price,category,location,seller_name,image_url,status,created_at,can_buy";

export type Listing = {
  id: string;
  title: string;
  description: string;
  price: number;
  category: CategoryId;
  location: string | null;
  seller_name: string;
  image_url: string;
  status: "active" | "sold";
  created_at: string;
  // True when the seller finished Stripe onboarding (computed in Supabase).
  can_buy?: boolean;
};

export const CATEGORIES = [
  { id: "electronics", label: "Electronics" },
  { id: "furniture", label: "Furniture" },
  { id: "home-garden", label: "Home & Garden" },
  { id: "clothing", label: "Clothing" },
  { id: "vehicles", label: "Vehicles" },
  { id: "sports", label: "Sports & Outdoors" },
  { id: "hobbies", label: "Hobbies" },
  { id: "free", label: "Free Stuff" },
] as const;

export type CategoryId = (typeof CATEGORIES)[number]["id"];

export function categoryLabel(id: string) {
  return CATEGORIES.find((c) => c.id === id)?.label ?? "Other";
}

export function isCategory(id: string | undefined): id is CategoryId {
  return !!id && CATEGORIES.some((c) => c.id === id);
}
