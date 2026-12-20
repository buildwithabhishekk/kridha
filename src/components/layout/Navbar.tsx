"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { usePathname } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { Menu, ShoppingCart, X, LogOut } from "lucide-react";
import { LanguageToggle } from "@/components/shared/LanguageToggle";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { LogoutConfirmModal } from "@/components/shared/LogoutButton";
import { Button } from "@/components/ui/Button";
import { useLogin } from "@/hooks/useLogin";
import { useLangStore } from "@/stores/langStore";

export function Navbar() {
  const t = useTranslations("nav");
  const { lang } = useLangStore();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const { isLoggedIn } = useLogin();

  const navLinks = [
    { href: "/", label: t("home") },
    { href: "/products", label: t("products") },
    {
      href: "/engineering",
      label: lang === "hi" ? "इंजीनियरिंग" : "Engineering",
    },
    {
      href: "/our-story",
      label: lang === "hi" ? "हमारी कहानी" : "Our Story",
    },
    {
      href: "/support",
      label: lang === "hi" ? "सहायता" : "Help",
    },
  ];

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <>
      <header className="sticky top-0 z-sticky w-full bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-border)]">
        <div className="max-w-page mx-auto flex items-center justify-between h-16 px-page-x md:px-page-x-md gap-4">
          {/* Brand + Primary Nav */}
          <div className="flex items-center gap-6 min-w-0">
            <Link href="/" className="flex items-center flex-shrink-0">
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
            <nav
              aria-label="Primary navigation"
              className="hidden lg:flex items-center gap-5"
            >
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`text-label-sm whitespace-nowrap transition-colors duration-150 ${
                    isActive(link.href)
                      ? "text-kridha-primary font-semibold"
                      : "text-[var(--color-text-muted)] hover:text-kridha-primary"
                  }`}
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Desktop Actions */}
          <div className="hidden md:flex items-center gap-2.5 flex-shrink-0">
            <LanguageToggle />
            <ThemeToggle />
            {isLoggedIn ? (
              <>
                <Link
                  href="/profile/cart"
                  aria-label={t("cart")}
                  title={t("cart")}
                  className="inline-flex items-center justify-center rounded-lg p-2 text-[var(--color-text)] hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                >
                  <ShoppingCart className="h-5 w-5" />
                </Link>
                <Button variant="primary" size="sm" asChild>
                  <Link href="/profile/dashboard">{t("dashboard")}</Link>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLogoutOpen(true)}
                >
                  <LogOut className="w-3.5 h-3.5 mr-1.5" />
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

          {/* Mobile / Tablet Menu Controls */}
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

        {/* Tablet sub-nav row (md..lg) so tablet users get all nav links cleanly */}
        <div className="hidden md:flex lg:hidden items-center gap-5 px-page-x-md py-2 border-t border-[var(--color-border)] bg-background-DEFAULT/70 dark:bg-background-dark/70">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-xs whitespace-nowrap transition-colors ${
                isActive(link.href)
                  ? "text-kridha-primary font-semibold"
                  : "text-[var(--color-text-muted)] hover:text-kridha-primary"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden absolute top-full left-0 right-0 bg-[var(--color-surface)] border-b border-[var(--color-border)] shadow-lg">
            <nav className="flex flex-col gap-2 p-4">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className={`px-3 py-2 rounded-lg text-label-md transition-colors ${
                    isActive(link.href)
                      ? "bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary font-semibold"
                      : "text-[var(--color-text-muted)] hover:text-kridha-primary"
                  }`}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {link.label}
                </Link>
              ))}
              <div className="flex flex-col gap-2.5 pt-3 mt-1 border-t border-[var(--color-border)]">
                {isLoggedIn ? (
                  <>
                    <Button variant="outline" size="sm" asChild>
                      <Link
                        href="/profile/cart"
                        onClick={() => setMobileMenuOpen(false)}
                      >
                        <ShoppingCart className="w-4 h-4 mr-1.5" />
                        {t("cart")}
                      </Link>
                    </Button>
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
                      onClick={() => {
                        setMobileMenuOpen(false);
                        setLogoutOpen(true);
                      }}
                    >
                      <LogOut className="w-4 h-4 mr-1.5" />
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

      <LogoutConfirmModal open={logoutOpen} onOpenChange={setLogoutOpen} />
    </>
  );
}
