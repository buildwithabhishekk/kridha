import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Devanagari } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { cn } from "@/lib/utils";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const devanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-devanagari",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kridha — किराना का भरोसेमंद साथी",
  description:
    "Hyperlocal B2B + B2C self-pickup marketplace for kirana owners and local suppliers — built by @buildwithabhishekK",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kridha",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#2A9D8F",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={cn(inter.variable, devanagari.variable, "font-sans")}
    >
      <body
        suppressHydrationWarning
        className="font-sans antialiased min-h-screen bg-[var(--color-bg)] text-[var(--color-text)]"
      >
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
