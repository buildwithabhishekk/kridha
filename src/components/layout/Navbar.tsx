"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Menu, ShoppingCart, X } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { LanguageToggle } from "@/components/shared/LanguageToggle";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { Button } from "@/components/ui/Button";
import { useLogin } from "@/hooks/useLogin";
import { AUTH_QUERY_KEY } from "@/hooks/useAuth";
import { stopTokenRefresher } from "@/lib/tokenRefresher";

export function Navbar() {
  const t = useTranslations("nav");
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isLoggedIn } = useLogin();
  const queryClient = useQueryClient();

  const navLinks = [
    { href: "/", label: t("home") },
    { href: "/products", label: t("products") },
    { href: "/engineering", label: "Engineering" },
  ];

  const isActive = (href: string) => pathname === href;

  async function handleLogout(reload = false) {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include",
    }).catch(() => {});
    stopTokenRefresher();
    queryClient.setQueryData(AUTH_QUERY_KEY, null);
    queryClient.clear();
    if (reload) window.location.reload();
  }

  return (
    <header className="sticky top-0 z-sticky w-full bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
      <div className="max-w-page mx-auto flex items-center justify-between h-16 px-page-x md:px-page-x-md">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center">
            <Image
              src="/images/kridha_logo_nav.png"
              alt="Kridha"
              width={36}
              height={36}
              className="md:hidden"
            />
            <Image
              src="/images/kridha_logo_footer.png"
              alt="Kridha"
              height={32}
              width={120}
              className="hidden md:block"
            />
          </Link>
          <nav className="hidden md:flex items-center gap-5">
            <Link
              href="/products"
              className={`text-label-sm transition-colors duration-150 ${
                isActive("/products")
                  ? "text-kridha-primary font-semibold"
                  : "text-[var(--color-text-muted)] hover:text-kridha-primary"
              }`}
            >
              {t("products")}
            </Link>
            <Link
              href="/engineering"
              className={`text-label-sm transition-colors duration-150 ${
                isActive("/engineering")
                  ? "text-kridha-primary font-semibold"
                  : "text-[var(--color-text-muted)] hover:text-kridha-primary"
              }`}
            >
              Engineering
            </Link>
          </nav>
        </div>

        {/* Desktop Actions — always render Login / Sign Up by default until logged-in state resolves */}
        <div className="hidden md:flex items-center gap-3">
          <LanguageToggle />
          <ThemeToggle />
          {isLoggedIn ? (
            <>
              <Link
                href="/profile/cart"
                aria-label="Shopping Cart"
                className="inline-flex items-center justify-center rounded-md p-2 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
              >
                <ShoppingCart className="h-5 w-5" />
              </Link>
              <Button variant="primary" size="sm" asChild>
                <Link href="/profile/dashboard">{t("dashboard")}</Link>
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleLogout(false)}
              >
                {t("logout")}
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" size="sm" asChild>
                <Link href="/login">{t("login")}</Link>
              </Button>
              <Button variant="primary" size="sm" asChild>
                <Link href="/signup">{t("get_started")}</Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile Actions */}
        <div className="md:hidden flex items-center gap-2">
          <ThemeToggle />
          <LanguageToggle />
          <button
            type="button"
            aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
            onClick={() => setMobileMenuOpen((open) => !open)}
            className="p-2 rounded-btn hover:bg-kridha-primary/20 transition"
          >
            {mobileMenuOpen ? (
              <X className="w-5 h-5" />
            ) : (
              <Menu className="w-5 h-5" />
            )}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden absolute top-full left-0 right-0 bg-[var(--color-surface)] border-b border-[var(--color-border)] shadow-md">
          <nav className="flex flex-col gap-3 p-4">
            {navLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`text-label-md transition-colors ${
                  isActive(link.href)
                    ? "text-kridha-primary font-semibold"
                    : "text-[var(--color-text-muted)] hover:text-kridha-primary"
                }`}
                onClick={() => setMobileMenuOpen(false)}
              >
                {link.label}
              </Link>
            ))}
            <div className="flex flex-col gap-2.5 pt-3 border-t border-[var(--color-border)]">
              {isLoggedIn ? (
                <>
                  <Button variant="primary" size="sm" asChild>
                    <Link
                      href="/profile/dashboard"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t("dashboard")}
                    </Link>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void handleLogout(true)}
                  >
                    {t("logout")}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant="outline" size="sm" asChild>
                    <Link
                      href="/login"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t("login")}
                    </Link>
                  </Button>
                  <Button variant="primary" size="sm" asChild>
                    <Link
                      href="/signup"
                      onClick={() => setMobileMenuOpen(false)}
                    >
                      {t("get_started")}
                    </Link>
                  </Button>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
