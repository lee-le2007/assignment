import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Asset Extractor",
  description: "Turn messy IT asset spreadsheets into a clean, reviewable inventory.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
