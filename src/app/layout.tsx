import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Chithila Transport PO Portal",
  description:
    "Document collection, driver scanning, ZIP bundling, and Hayleys/Advantis Reply-All automation for Chithila Transport Services.",
  icons: {
    icon: "/images/chithila-logo.png",
    apple: "/images/chithila-logo.png",
  },
  appleWebApp: {
    capable: true,
    title: "Chithila PO",
    statusBarStyle: "black-translucent",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="min-h-full bg-slate-50 text-slate-900">{children}</body>
    </html>
  );
}
