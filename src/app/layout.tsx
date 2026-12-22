import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";
import Link from "next/link";
import "./globals.css";

const geist = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Marketplace", template: "%s · Marketplace" },
  description: "Buy and sell locally. A mini Facebook-style marketplace built with Next.js and Supabase.",
};

export const viewport: Viewport = {
  themeColor: "#f7f7f5",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className={`${geist.variable} min-h-dvh`}>
        {children}
        <footer className="mx-auto max-w-6xl px-4 pb-10 pt-16 text-xs text-faint sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-6">
            <Link href="/" className="font-medium text-muted hover:text-ink">Marketplace</Link>
            <span>Built by Milan Atmoredjo with Next.js, Supabase and Vercel</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
