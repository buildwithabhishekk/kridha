"use client";

import { useTranslations } from "next-intl";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/Button";
import { useLogin } from "@/hooks/useLogin";
import { useLangStore } from "@/stores/langStore";

export function HeroSection() {
  const t = useTranslations("hero");
  const { lang } = useLangStore();
  const { isLoggedIn } = useLogin();
  const hi = lang === "hi";

  return (
    <section className="relative bg-hero-pattern dark:bg-gradient-to-b dark:from-gray-900 dark:to-gray-800 py-14 lg:py-20">
      <div className="max-w-page mx-auto px-page-x md:px-page-x-md">
        <div className="lg:flex lg:items-center lg:gap-12 lg:justify-around">
          {/* Left side */}
          <div className="lg:w-11/20 mb-10 lg:mb-0">
            <div className="inline-flex items-center gap-2 bg-kridha-accent/20 border border-kridha-accent/40 text-yellow-800 dark:text-amber-300 px-3 py-1.5 rounded-pill text-label-sm font-semibold mb-5">
              <span className="w-2 h-2 bg-kridha-accent rounded-full animate-pulse" />
              {t("badge")}
            </div>

            <h1 className="text-display-md sm:text-display-lg lg:text-display-xl font-bold text-[var(--color-text)] leading-tight mb-4">
              {t("headline")
                .split(" ")
                .map((word, i) => (
                  <span
                    key={i}
                    className={i === 1 ? "text-kridha-primary" : ""}
                  >
                    {word}{" "}
                  </span>
                ))}
            </h1>

            <p className="text-body-lg text-[var(--color-text-muted)] max-w-content mb-7">
              {t("subheadline")}
            </p>

            {/* CTAs — always visible immediately */}
            <div className="flex flex-col sm:flex-row gap-3.5 mb-7">
              <Button variant="primary" size="lg" asChild>
                <Link href="/products">{t("cta_buyer")}</Link>
              </Button>

              {isLoggedIn ? (
                <Button variant="outline" size="lg" asChild>
                  <Link href="/profile/dashboard">
                    {hi ? "डैशबोर्ड पर जाएं" : "Go to Dashboard"}
                  </Link>
                </Button>
              ) : (
                <Button variant="outline" size="lg" asChild>
                  <Link href="/signup?role=seller">{t("cta_seller")}</Link>
                </Button>
              )}
            </div>

            {/* Trust row */}
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                <div className="w-8 h-8 bg-kridha-primary rounded-full flex items-center justify-center text-white text-sm font-bold">
                  र
                </div>
                <div className="w-8 h-8 bg-kridha-accent rounded-full flex items-center justify-center text-gray-900 text-sm font-bold">
                  स
                </div>
                <div className="w-8 h-8 bg-orange-500 rounded-full flex items-center justify-center text-white text-sm font-bold">
                  म
                </div>
              </div>
              <span className="text-body-sm text-[var(--color-text-muted)]">
                {hi
                  ? "गोरखपुर और आसपास 50+ सत्यापित विक्रेता"
                  : "50+ verified local suppliers in Gorakhpur"}
              </span>
            </div>
          </div>

          {/* Right side - Order pickup preview */}
          <div className="lg:w-9/20 hidden sm:block">
            <div className="bg-[var(--color-surface)] dark:bg-surface-dark rounded-card shadow-card p-6 border border-[var(--color-border)]">
              <div className="flex flex-col items-center gap-3 mb-4">
                <span className="font-semibold text-[var(--color-text)]">
                  {hi ? "ऑर्डर #KR-2026-4812" : "Order #KR-2026-4812"}
                </span>
                <Image
                  src="/images/kridha_logo_nav.png"
                  alt="Kridha"
                  width={220}
                  height={220}
                  className="w-44 h-44 object-contain"
                />
              </div>
              <div className="space-y-3">
                <div className="flex justify-between text-sm">
                  <span className="text-[var(--color-text-muted)]">
                    {hi ? "स्थिति" : "Status"}
                  </span>
                  <span className="text-kridha-primary font-semibold">
                    {hi ? "पिकअप के लिए तैयार" : "Ready for pickup"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs text-[var(--color-text-muted)]">
                    {hi ? "पिकअप OTP" : "Pickup OTP"}
                  </span>
                  <div className="flex gap-2">
                    {[4, 8, 2, 9].map((digit, idx) => (
                      <div
                        key={idx}
                        className="w-9 h-9 border-2 border-kridha-accent rounded-lg flex items-center justify-center font-bold text-kridha-primary"
                      >
                        {digit}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
