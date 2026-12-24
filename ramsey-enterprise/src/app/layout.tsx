import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "RAMSEY AI — BOTNEXA Enterprise Platform",
  description: "A secure, tenant-isolated AI assistant platform by BOTNEXA."
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0F1216"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-obsidian text-crisp antialiased">{children}</body>
    </html>
  );
}
