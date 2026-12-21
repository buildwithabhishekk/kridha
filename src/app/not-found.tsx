"use client";

/**
 * Context-aware 404 Not Found page (`src/app/not-found.tsx`).
 *
 * Security & UX guarantees:
 * - Zero automatic redirect timer (prevents accidentally bouncing admins onto the public
 *   homepage with an active `kridha_admin` cookie and no logout control).
 * - Adapts navigation to the active route surface (`/admin/*`, `/seller/*`, `/profile/*`, public)
 *   and provides a direct Admin Logout button whenever an admin hits an unknown `/admin/*` URL.
 */

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  LogOut,
  Home,
  ShoppingBag,
  ShieldAlert,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useLangStore } from "@/stores/langStore";

export default function NotFoundPage() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const [loggingOut, setLoggingOut] = useState(false);

  const isAdminArea = pathname.startsWith("/admin");
  const isSellerArea = pathname.startsWith("/seller");
  const isProfileArea = pathname.startsWith("/profile");

  async function handleAdminLogout() {
    setLoggingOut(true);
    try {
      await fetch("/api/admin/auth/logout", {
        method: "POST",
        credentials: "include",
      }).catch(() => {});
      router.replace("/admin/login");
      router.refresh();
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-background-DEFAULT dark:bg-background-dark flex items-center justify-center px-page-x py-8">
      <div className="max-w-md w-full bg-[var(--color-surface)] dark:bg-surface-dark rounded-modal shadow-modal border border-border-DEFAULT dark:border-border-dark p-7 sm:p-8 text-center">
        <div className="flex justify-center mb-4">
          {isAdminArea ? (
            <div className="w-12 h-12 rounded-2xl bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6" />
            </div>
          ) : (
            <Image
              src="/images/kridha_logo_nav.png"
              alt="Kridha"
              width={48}
              height={48}
            />
          )}
        </div>

        <p className="text-6xl font-extrabold text-kridha-primary/25 dark:text-kridha-primary/30 leading-none select-none">
          404
        </p>
        <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text)] mt-2">
          {isAdminArea
            ? "Admin Page Not Found"
            : hi
              ? "पेज नहीं मिला"
              : "Page Not Found"}
        </h1>
        <p className="text-sm text-muted-DEFAULT dark:text-muted-dark mt-2 leading-relaxed">
          {isAdminArea
            ? "This admin route does not exist. Return to the Admin Panel or sign out of your admin session."
            : hi
              ? "आप जिस पेज को खोज रहे हैं वह उपलब्ध नहीं है या हटा दिया गया है।"
              : "The page you are looking for does not exist or may have been moved."}
        </p>

        <div className="flex flex-col sm:flex-row gap-3 mt-7">
          {isAdminArea ? (
            <>
              <Button variant="primary" size="lg" className="flex-1" asChild>
                <Link
                  href="/admin/sellers"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  Admin Panel
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="flex-1"
                loading={loggingOut}
                onClick={() => void handleAdminLogout()}
              >
                <LogOut className="w-4 h-4 mr-1.5" />
                Admin Logout
              </Button>
            </>
          ) : isSellerArea ? (
            <>
              <Button variant="primary" size="lg" className="flex-1" asChild>
                <Link
                  href="/seller/dashboard"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {hi ? "विक्रेता डैशबोर्ड" : "Seller Hub"}
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="flex-1" asChild>
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {hi ? "सामान देखें" : "Products"}
                </Link>
              </Button>
            </>
          ) : isProfileArea ? (
            <>
              <Button variant="primary" size="lg" className="flex-1" asChild>
                <Link
                  href="/profile/dashboard"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ArrowLeft className="w-4 h-4" />
                  {hi ? "मेरा खाता" : "My Account"}
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="flex-1" asChild>
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {hi ? "सामान देखें" : "Products"}
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button variant="primary" size="lg" className="flex-1" asChild>
                <Link
                  href="/"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <Home className="w-4 h-4" />
                  {hi ? "होम पर जाएं" : "Go to Home"}
                </Link>
              </Button>
              <Button variant="outline" size="lg" className="flex-1" asChild>
                <Link
                  href="/products"
                  className="inline-flex items-center justify-center gap-2"
                >
                  <ShoppingBag className="w-4 h-4" />
                  {hi ? "सामान देखें" : "Browse Products"}
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
