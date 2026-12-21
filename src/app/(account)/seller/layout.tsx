"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Box,
  ShoppingCart,
  User,
  Bell,
  BadgePercent,
  ClipboardClock,
  ListCollapse,
  Star,
  CreditCard,
  X,
} from "lucide-react";
import { AuthGuard } from "@/components/layout/AuthGuard";
import { useAuth } from "@/hooks/useAuth";
import { ThemeToggle } from "@/components/shared/ThemeToggle";
import { LanguageToggle } from "@/components/shared/LanguageToggle";
import * as Dialog from "@radix-ui/react-dialog";
import { RoleToggle } from "@/components/shared/RoleToggle";
import { LogoutButton } from "@/components/shared/LogoutButton";
import { useLangStore } from "@/stores/langStore";

const sellerNav = [
  {
    href: "/seller/dashboard",
    labelEn: "Overview",
    labelHi: "स्टोर होम",
    icon: User,
  },
  {
    href: "/seller/products",
    labelEn: "My Products",
    labelHi: "मेरा सामान",
    icon: ShoppingCart,
  },
  {
    href: "/seller/orders",
    labelEn: "My Orders",
    labelHi: "मेरे ऑर्डर",
    icon: Box,
  },
  {
    href: "/seller/deals",
    labelEn: "Deals",
    labelHi: "ऑफर / डील",
    icon: BadgePercent,
  },
  {
    href: "/seller/pickupWindows",
    labelEn: "Pickup Windows",
    labelHi: "पिकअप का समय",
    icon: ClipboardClock,
  },
  {
    href: "/seller/reviews",
    labelEn: "Reviews",
    labelHi: "रिव्यू",
    icon: Star,
  },
  {
    href: "/seller/payouts",
    labelEn: "Payouts",
    labelHi: "पेमेंट",
    icon: CreditCard,
  },
];

const accountNav = [
  {
    href: "/seller/notifications",
    labelEn: "Notifications",
    labelHi: "नोटिफिकेशन",
    icon: Bell,
  },
];

const bottomTabs = [
  { href: "/seller/dashboard", labelEn: "Home", labelHi: "होम", icon: User },
  {
    href: "/seller/products",
    labelEn: "Products",
    labelHi: "सामान",
    icon: ShoppingCart,
  },
  { href: "/seller/orders", labelEn: "Orders", labelHi: "ऑर्डर", icon: Box },
  {
    href: "/seller/deals",
    labelEn: "Deals",
    labelHi: "ऑफर",
    icon: BadgePercent,
  },
  { href: "#", labelEn: "More", labelHi: "अधिक", icon: ListCollapse },
];

export default function AccountLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const { isSeller } = useAuth();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const [moreOpen, setMoreOpen] = useState(false);

  const renderNav = (items: typeof sellerNav, closeOnClick = false) =>
    items.map((item) => {
      const active = pathname === item.href;
      const Icon = item.icon;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => {
            if (closeOnClick) setMoreOpen(false);
          }}
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-body-sm transition ${
            active
              ? "bg-kridha-secondary text-kridha-primary font-semibold"
              : "text-[var(--color-text-muted)] hover:bg-background-subtle"
          }`}
        >
          <Icon className="w-4 h-4 flex-shrink-0" />
          <span className="truncate">{hi ? item.labelHi : item.labelEn}</span>
        </Link>
      );
    });

  return (
    <AuthGuard requireSeller>
      <div className="min-h-screen bg-[var(--color-bg)]">
        {/* Desktop Sidebar (w-64): Logo + Language/Theme toggles on row 1, full-width RoleToggle on row 2 */}
        <aside className="hidden lg:block bg-[var(--color-surface)] dark:bg-surface-dark border-r border-[var(--color-border)] h-screen fixed left-0 top-0 pt-5 pb-6 overflow-y-auto z-sticky w-64">
          <div className="flex items-center justify-between gap-2 px-3 mb-4">
            <Link
              href="/"
              className="flex items-center gap-2 min-w-0 flex-shrink-0"
            >
              <Image
                src="/images/kridha_logo_nav.png"
                alt="Kridha"
                width={30}
                height={30}
              />
              <span className="text-base font-bold text-kridha-primary tracking-tight">
                Kridha
              </span>
            </Link>
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <LanguageToggle />
              <ThemeToggle />
            </div>
          </div>

          <div className="px-3 mb-5">
            <RoleToggle fullWidth />
          </div>

          <div className="px-2 space-y-1">
            {renderNav(sellerNav)}
            <div className="pt-4 mt-4 border-t border-[var(--color-border)]">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)] px-3.5 mb-2">
                {hi ? "अकाउंट" : "Account"}
              </div>
              {renderNav(accountNav)}
              <div className="mt-1">
                <LogoutButton />
              </div>
            </div>
          </div>
        </aside>

        <div className="lg:ml-64">
          <div className="lg:hidden px-page-x py-3.5 flex items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-surface)]">
            <Link href="/" className="flex items-center gap-2.5">
              <Image
                src="/images/kridha_logo_nav.png"
                alt="Kridha"
                width={32}
                height={32}
              />
              <span className="text-h5 font-bold text-kridha-primary">
                Kridha
              </span>
            </Link>
            <div className="flex items-center gap-1.5">
              <LanguageToggle />
              <ThemeToggle />
              <Link
                href="/seller/notifications"
                aria-label={hi ? "नोटिफिकेशन" : "Notifications"}
                className="p-2 rounded-btn hover:bg-kridha-primary/15 transition"
              >
                <Bell className="w-5 h-5 text-[var(--color-text-muted)]" />
              </Link>
            </div>
          </div>

          <div className="pt-6 pb-20 lg:pt-8 lg:px-8">{children}</div>
        </div>

        <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-[var(--color-surface)] border-t border-[var(--color-border)] flex justify-around py-2 z-sticky">
          {bottomTabs.map((tab) => {
            const active = pathname === tab.href;
            const Icon = tab.icon;

            if (tab.labelEn === "More") {
              return (
                <Dialog.Root
                  key="more"
                  open={moreOpen}
                  onOpenChange={setMoreOpen}
                >
                  <Dialog.Trigger asChild>
                    <button
                      type="button"
                      className="flex flex-col items-center gap-1"
                    >
                      <Icon className="w-5 h-5 text-[var(--color-text-muted)]" />
                      <span className="text-label-sm">
                        {hi ? tab.labelHi : tab.labelEn}
                      </span>
                    </button>
                  </Dialog.Trigger>

                  <Dialog.Portal>
                    <Dialog.Overlay className="fixed inset-0 bg-black/40 backdrop-blur-sm z-overlay" />

                    <Dialog.Content className="fixed bottom-0 left-0 right-0 bg-[var(--color-surface)] rounded-t-2xl p-4 max-h-[85vh] overflow-y-auto z-modal animate-slide-up">
                      <div className="flex items-center justify-between mb-4">
                        <Dialog.Title className="text-base font-semibold">
                          {hi ? "मेनू" : "Menu"}
                        </Dialog.Title>

                        <Dialog.Close asChild>
                          <button
                            type="button"
                            aria-label={hi ? "बंद करें" : "Close"}
                            className="p-2 rounded-full hover:bg-gray-100 dark:hover:bg-gray-800 transition"
                          >
                            <X className="w-5 h-5" />
                          </button>
                        </Dialog.Close>
                      </div>

                      <div className="mb-4">
                        <RoleToggle
                          fullWidth
                          onSelect={() => setMoreOpen(false)}
                        />
                      </div>

                      {isSeller && (
                        <div className="mb-4 space-y-1">
                          {renderNav(sellerNav, true)}
                        </div>
                      )}

                      <div className="pt-3 border-t border-[var(--color-border)]">
                        <p className="text-xs text-[var(--color-text-muted)] mb-2 px-1">
                          {hi ? "अकाउंट" : "Account"}
                        </p>
                        <div className="space-y-1">
                          {renderNav(accountNav, true)}
                        </div>
                        <div className="mt-2">
                          <LogoutButton />
                        </div>
                      </div>
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
              );
            }

            return (
              <Link
                key={tab.href}
                href={tab.href}
                className="flex flex-col items-center gap-1"
              >
                <Icon
                  className={`w-5 h-5 ${active ? "text-kridha-primary" : "text-[var(--color-text-muted)]"}`}
                />
                <span
                  className={`text-label-sm ${active ? "text-kridha-primary" : "text-[var(--color-text-muted)]"}`}
                >
                  {hi ? tab.labelHi : tab.labelEn}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </AuthGuard>
  );
}
