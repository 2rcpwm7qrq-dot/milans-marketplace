"use server";

import { headers } from "next/headers";
import { supabase } from "@/lib/supabase";
import { emailEnabled, escapeHtml, sendMail } from "@/lib/email";
import { EMAIL_RE } from "@/lib/format";

async function origin() {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "milans-marketplace.vercel.app";
  const proto = h.get("x-forwarded-proto") ?? "https";
  return `${proto}://${host}`;
}

export type MessageResult = { ok: true; emailed: boolean } | { ok: false; error: string };

export async function sendMessage(input: {
  listingId: string;
  name: string;
  email: string;
  body: string;
}): Promise<MessageResult> {
  if (!supabase) return { ok: false, error: "The marketplace isn't connected yet." };
  const name = input.name.trim();
  const email = input.email.trim();
  const body = input.body.trim();
  if (!name) return { ok: false, error: "Add your name so the seller knows who's asking." };
  if (!EMAIL_RE.test(email)) return { ok: false, error: "That email doesn't look right." };
  if (!body) return { ok: false, error: "Write a message first." };
  if (body.length > 1000) return { ok: false, error: "Keep it under 1,000 characters." };

  const { data, error } = await supabase.rpc("send_message", {
    p_listing: input.listingId,
    p_buyer_name: name,
    p_buyer_email: email,
    p_body: body,
  });
  if (error || !data) return { ok: false, error: "Couldn't send that. Please try again." };

  let emailed = false;
  if (emailEnabled()) {
    const site = await origin();
    const link = `${site}/listing/${input.listingId}`;
    emailed = await sendMail({
      to: data.seller_email,
      replyTo: email,
      subject: `New message about "${data.title}"`,
      text: `${name} (${email}) wrote about ${data.title}:\n\n${body}\n\nReply to this email to answer them.\nListing: ${link}`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111">
        <p style="color:#6b6b6b;margin:0 0 8px">New message about <a href="${link}" style="color:#111">${escapeHtml(data.title)}</a></p>
        <p style="margin:0 0 4px"><strong>${escapeHtml(name)}</strong> &middot; ${escapeHtml(email)}</p>
        <blockquote style="margin:12px 0;padding:12px 16px;background:#f4f4f2;border-radius:12px">${escapeHtml(body).replace(/\n/g, "<br>")}</blockquote>
        <p style="color:#6b6b6b;margin:0">Reply to this email to answer them.</p></div>`,
    });
  }
  return { ok: true, emailed };
}

// After a listing is created, email the seller their private seller link.
export async function listingCreated(listingId: string, token: string): Promise<boolean> {
  if (!supabase || !emailEnabled()) return false;
  const { data, error } = await supabase.rpc("seller_inbox", { p_listing: listingId, p_token: token });
  if (error || !data) return false;
  const site = await origin();
  const manage = `${site}/manage/${listingId}?key=${token}`;
  const title = data.listing.title as string;
  return sendMail({
    to: data.listing.seller_email,
    subject: `Your listing "${title}" is live`,
    text: `Your listing is live: ${site}/listing/${listingId}\n\nKeep this private link to read buyer messages, mark it sold or remove it:\n${manage}`,
    html: `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#111">
      <p><strong>${escapeHtml(title)}</strong> is live on the marketplace.</p>
      <p><a href="${site}/listing/${listingId}" style="color:#111">View your listing</a></p>
      <p style="color:#6b6b6b">Keep this private link to read buyer messages, mark it sold or remove it:<br>
      <a href="${manage}" style="color:#111">${manage}</a></p></div>`,
  });
}
