import "server-only";
import nodemailer from "nodemailer";

type Mail = { to: string; subject: string; text: string; html: string; replyTo?: string };

// Sends a real email when a provider is configured in the environment:
//   Resend:  RESEND_API_KEY (+ optional MAIL_FROM, e.g. "Marketplace <hi@yourdomain.com>")
//   SMTP:    SMTP_USER + SMTP_PASS (+ optional SMTP_HOST/SMTP_PORT, defaults to Gmail)
// Without one, messages are still saved in Supabase and sellers read them
// through their private seller link.
export function emailEnabled() {
  return Boolean(process.env.RESEND_API_KEY || (process.env.SMTP_USER && process.env.SMTP_PASS));
}

export async function sendMail(mail: Mail): Promise<boolean> {
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.MAIL_FROM || "Marketplace <onboarding@resend.dev>",
          to: [mail.to],
          subject: mail.subject,
          text: mail.text,
          html: mail.html,
          reply_to: mail.replyTo,
        }),
      });
      return res.ok;
    }
    if (process.env.SMTP_USER && process.env.SMTP_PASS) {
      const transport = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 465),
        secure: Number(process.env.SMTP_PORT || 465) === 465,
        auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      });
      await transport.sendMail({
        from: process.env.MAIL_FROM || `Marketplace <${process.env.SMTP_USER}>`,
        ...mail,
      });
      return true;
    }
  } catch (err) {
    console.error("Email failed", err);
  }
  return false;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
