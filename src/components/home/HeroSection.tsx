"use client";

/**
 * Responsive E-Commerce Marketplace Hero (`src/components/home/HeroSection.tsx`).
 *
 * - Mobile (`< 640px`): Location strip -> top search bar -> compact visual banner card
 *   with badge, headline & CTAs above the fold -> swipeable trending chips.
 * - Tablet / iPad Portrait (`640px–1023px`, `sm`–`md`): Full-width search bar -> spacious
 *   landscape banner card (headline + CTAs left, bulk-tier proof pill right) -> balanced
 *   3-column trust strip underneath.
 * - iPad Landscape (`1024px–1279px`, `lg`) & Desktop (`1280px+`, `xl`): Equal-height
 *   `items-stretch` 12-column storefront grid where the right-hand photo fills the exact
 *   height of the left column (zero awkward empty vertical gap or cramped copy).
 * - Zero `useEffect`, conversational Hindi & English synced with `useLangStore`.
 */

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Search,
  MapPin,
  ShieldCheck,
  Tag,
  Store,
  ArrowRight,
  KeyRound,
  BadgeCheck,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { useLogin } from "@/hooks/useLogin";
import { useLangStore } from "@/stores/langStore";

const TRENDING_SEARCHES = [
  { q: "Basmati", en: "Basmati Rice", hi: "बासमती चावल" },
  { q: "Mustard Oil", en: "Mustard Oil", hi: "सरसों तेल" },
  { q: "Toor Dal", en: "Toor Dal", hi: "अरहर दाल" },
  { q: "Atta", en: "Chakki Atta", hi: "चक्की आटा" },
  { q: "Turmeric", en: "Spices", hi: "मसाले" },
];

export function HeroSection() {
  const router = useRouter();
  const { lang } = useLangStore();
  const { isLoggedIn } = useLogin();
  const hi = lang === "hi";
  const [query, setQuery] = useState("");

  function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = query.trim();
    router.push(
      trimmed ? `/products?q=${encodeURIComponent(trimmed)}` : "/products",
    );
  }

  return (
    <section className="relative bg-gradient-to-b from-kridha-secondary/60 via-background-DEFAULT to-background-DEFAULT dark:from-surface-dark dark:via-background-dark dark:to-background-dark border-b border-border-DEFAULT dark:border-border-dark py-4 sm:py-6 lg:py-9 xl:py-14">
      <div className="max-w-page mx-auto px-3.5 sm:px-page-x-md">
        {/* ══════════════════════════════════════════════════════════════════
            MOBILE & TABLET PORTRAIT HERO (< 1024px)
           ══════════════════════════════════════════════════════════════════ */}
        <div className="lg:hidden space-y-3 sm:space-y-4">
          {/* Row 1: Compact Location Strip */}
          <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
            <div className="inline-flex items-center gap-1.5 text-[var(--color-text)] font-semibold min-w-0">
              <MapPin className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-kridha-primary flex-shrink-0" />
              <span className="truncate">
                {hi ? "गोरखपुर · थोक पिकअप" : "Gorakhpur · Local Wholesale"}
              </span>
            </div>
            <Link
              href={isLoggedIn ? "/profile/dashboard" : "/signup?role=seller"}
              className="inline-flex items-center gap-1 text-[11px] sm:text-xs font-semibold text-kridha-primary flex-shrink-0 hover:underline"
            >
              {isLoggedIn ? (
                <>
                  <span>{hi ? "मेरा खाता" : "My Account"}</span>
                  <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                </>
              ) : (
                <>
                  <Store className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  <span>{hi ? "सामान बेचें" : "Start Selling"}</span>
                </>
              )}
            </Link>
          </div>

          {/* Row 2: Instant Top Search Bar */}
          <form
            onSubmit={handleSearch}
            className="flex items-center gap-1.5 p-1 sm:p-1.5 rounded-xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-strong dark:border-border-dark shadow-xs focus-within:border-kridha-primary focus-within:ring-2 focus-within:ring-kridha-primary/20 transition-all"
          >
            <div className="relative flex-1 flex items-center">
              <Search className="w-4 h-4 text-muted-DEFAULT ml-2.5 flex-shrink-0" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  hi
                    ? "चावल, सरसों तेल, दाल, आटा खोजें..."
                    : "Search rice, mustard oil, dal, atta..."
                }
                aria-label={hi ? "सामान खोजें" : "Search products"}
                className="w-full px-2 py-2 bg-transparent text-sm text-[var(--color-text)] placeholder:text-muted-DEFAULT outline-none"
              />
            </div>
            <button
              type="submit"
              className="px-3.5 sm:px-5 py-2 rounded-lg bg-kridha-primary hover:bg-kridha-primary-hover text-white text-xs sm:text-sm font-semibold flex-shrink-0 transition-colors"
            >
              {hi ? "खोजें" : "Search"}
            </button>
          </form>

          {/* Row 3: Full-Bleed Visual Banner Card */}
          <div className="relative rounded-2xl overflow-hidden border border-border-DEFAULT dark:border-border-dark shadow-md aspect-[4/3] min-h-[250px] sm:aspect-[16/9] sm:min-h-[300px] md:aspect-[16/7.5] md:max-h-[380px]">
            <Image
              src="/images/hero-marketplace.webp"
              alt={
                hi
                  ? "ताज़ा बासमती चावल, सरसों तेल, दालें, मसाले और सब्ज़ियां"
                  : "Fresh wholesale Indian grocery staples including basmati rice, mustard oil, dal, spices, and produce"
              }
              fill
              priority
              sizes="100vw"
              className="object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/82 via-black/45 to-black/15" />

            <div className="absolute inset-0 p-4 sm:p-6 md:p-7 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 sm:py-1 rounded-full bg-kridha-accent text-gray-950 text-[10px] sm:text-xs font-bold uppercase tracking-wide shadow-sm">
                  <Tag className="w-3 h-3" />
                  {hi ? "सीधे थोक भाव" : "Direct Wholesale"}
                </span>
                <span className="px-2.5 py-0.5 sm:py-1 rounded-full bg-black/55 backdrop-blur-sm text-white text-[10px] sm:text-xs font-medium">
                  {hi ? "₹0 डिलीवरी चार्ज" : "₹0 Delivery Fee"}
                </span>
              </div>

              <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-3 md:gap-6">
                <div className="space-y-2.5 max-w-lg">
                  <div>
                    <h1 className="text-xl sm:text-2xl md:text-3xl font-extrabold text-white leading-tight drop-shadow-sm">
                      {hi
                        ? "ताज़ा थोक सामान, सीधे पास के दुकानदार से"
                        : "Fresh Wholesale Groceries, Direct from Local Suppliers"}
                    </h1>
                    <p className="text-[11px] sm:text-xs md:text-sm text-white/90 mt-1 line-clamp-2">
                      {hi
                        ? "सिर्फ 5% एडवांस दें · दुकान पर माल जाँचें · 4-अंकों के OTP से पिकअप"
                        : "Lock stock with 5% advance · Inspect in person · 4-digit OTP pickup"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/products?dealActive=true"
                      className="inline-flex items-center gap-1.5 px-4 py-2 sm:py-2.5 rounded-xl bg-kridha-primary hover:bg-kridha-primary-hover text-white text-xs sm:text-sm font-bold shadow-btn-primary transition-colors"
                    >
                      <Tag className="w-3.5 h-3.5" />
                      {hi ? "आज के ऑफर देखें" : "Shop Deals"}
                    </Link>
                    <Link
                      href="/products"
                      className="inline-flex items-center gap-1 px-3.5 py-2 sm:py-2.5 rounded-xl bg-white/95 hover:bg-white text-gray-900 text-xs sm:text-sm font-semibold shadow-sm transition-colors"
                    >
                      {hi ? "सारा सामान" : "Browse All"}
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>

                {/* Extra proof card visible on tablets (`md+`) to balance wide hero image */}
                <div className="hidden md:block flex-shrink-0 px-4 py-2.5 rounded-xl bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm shadow-sm text-left">
                  <p className="text-xs font-bold text-gray-900 dark:text-white">
                    {hi ? "थोक रेट स्लैब" : "Live Bulk Price Tiers"}
                  </p>
                  <p className="text-[11px] text-kridha-primary font-semibold mt-0.5">
                    {hi
                      ? "ज़्यादा मात्रा पर सीधी बचत"
                      : "Save more on larger quantities"}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Row 4: Quick Search Chips + Tablet Trust Bar */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-2.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
              {TRENDING_SEARCHES.map((item) => (
                <Link
                  key={item.q}
                  href={`/products?q=${encodeURIComponent(item.q)}`}
                  className="px-2.5 py-1 rounded-full bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark text-[11px] sm:text-xs font-medium text-[var(--color-text)]/85 hover:border-kridha-primary hover:text-kridha-primary flex-shrink-0 transition-colors"
                >
                  {hi ? item.hi : item.en}
                </Link>
              ))}
            </div>

            <div className="hidden md:flex items-center gap-4 text-xs font-medium text-[var(--color-text)] flex-shrink-0">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-kridha-primary" />
                {hi ? "5% एडवांस" : "5% Advance"}
              </span>
              <span className="inline-flex items-center gap-1">
                <KeyRound className="w-3.5 h-3.5 text-kridha-primary" />
                {hi ? "OTP पिकअप" : "OTP Pickup"}
              </span>
              <span className="inline-flex items-center gap-1">
                <BadgeCheck className="w-3.5 h-3.5 text-kridha-primary" />
                {hi ? "वेरिफाइड दुकानदार" : "Verified Sellers"}
              </span>
            </div>
          </div>
        </div>

        {/* ══════════════════════════════════════════════════════════════════
            IPAD LANDSCAPE & DESKTOP HERO (lg+): Equal-Height 12-Col Grid
           ══════════════════════════════════════════════════════════════════ */}
        <div className="hidden lg:grid lg:grid-cols-12 gap-7 xl:gap-10 items-stretch">
          {/* Left: Balanced Storefront Value Prop + Search + CTAs */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4 xl:gap-5 py-1">
            <div className="space-y-3.5 xl:space-y-4">
              <div className="inline-flex items-center gap-2 bg-white dark:bg-surface-dark border border-kridha-primary/30 text-kridha-primary px-3 py-1 rounded-full text-xs font-semibold shadow-xs w-fit">
                <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                <span>
                  {hi
                    ? "गोरखपुर · पास के वेरिफाइड थोक दुकानदार"
                    : "Gorakhpur · Verified Local Wholesale & Kirana Pickup"}
                </span>
              </div>

              <h1 className="text-[2.15rem] xl:text-[2.7rem] font-extrabold text-[var(--color-text)] leading-[1.15] tracking-tight">
                {hi ? (
                  <>
                    ताज़ा थोक <span className="text-kridha-primary">सामान</span>,
                    सीधे पास के दुकानदार से
                  </>
                ) : (
                  <>
                    Fresh Wholesale{" "}
                    <span className="text-kridha-primary">Groceries</span>,
                    Direct from Local Suppliers
                  </>
                )}
              </h1>

              <p className="text-sm xl:text-base text-muted-DEFAULT dark:text-muted-dark max-w-xl leading-relaxed">
                {hi
                  ? "चावल, सरसों तेल, दाल, आटा और मसाले थोक भाव पर बुक करें। ऑनलाइन सिर्फ 5% एडवांस दें, दुकान पर माल जाँचें और 4-अंकों के OTP से पिकअप पूरा करें।"
                  : "Compare wholesale bulk tiers across nearby mills and kirana suppliers. Lock stock with a 5% online advance, inspect goods in person, and complete pickup with a 4-digit OTP."}
              </p>

              {/* E-Commerce Inline Search Bar */}
              <form
                onSubmit={handleSearch}
                className="flex items-center gap-2 p-1.5 rounded-xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-strong dark:border-border-dark shadow-sm focus-within:border-kridha-primary focus-within:ring-2 focus-within:ring-kridha-primary/20 transition-all"
              >
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-muted-DEFAULT ml-2.5 flex-shrink-0" />
                  <input
                    type="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      hi
                        ? "चावल, सरसों तेल, दाल, आटा, मसाले खोजें..."
                        : "Search basmati rice, mustard oil, dal, atta..."
                    }
                    aria-label={hi ? "सामान खोजें" : "Search products"}
                    className="w-full px-2.5 py-2 bg-transparent text-sm text-[var(--color-text)] placeholder:text-muted-DEFAULT outline-none"
                  />
                </div>
                <Button type="submit" variant="primary" size="md">
                  {hi ? "खोजें" : "Search"}
                </Button>
              </form>

              {/* Trending Quick-Search Chips */}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-muted-DEFAULT dark:text-muted-dark font-medium mr-1">
                  {hi ? "लोकप्रिय:" : "Popular:"}
                </span>
                {TRENDING_SEARCHES.map((item) => (
                  <Link
                    key={item.q}
                    href={`/products?q=${encodeURIComponent(item.q)}`}
                    className="px-2.5 py-1 rounded-full bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark text-[var(--color-text)]/85 hover:border-kridha-primary hover:text-kridha-primary transition-colors"
                  >
                    {hi ? item.hi : item.en}
                  </Link>
                ))}
              </div>
            </div>

            <div className="space-y-4">
              {/* Primary Storefront CTAs */}
              <div className="flex flex-wrap items-center gap-3">
                <Button variant="primary" size="lg" asChild>
                  <Link
                    href="/products?dealActive=true"
                    className="inline-flex items-center gap-2"
                  >
                    <Tag className="w-4 h-4" />
                    {hi ? "आज के ऑफर देखें" : "Shop Today's Deals"}
                  </Link>
                </Button>

                {isLoggedIn ? (
                  <Button variant="outline" size="lg" asChild>
                    <Link
                      href="/profile/dashboard"
                      className="inline-flex items-center gap-1.5"
                    >
                      {hi ? "मेरा खाता" : "My Account"}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </Button>
                ) : (
                  <Button variant="outline" size="lg" asChild>
                    <Link
                      href="/signup?role=seller"
                      className="inline-flex items-center gap-1.5"
                    >
                      <Store className="w-4 h-4" />
                      {hi ? "सामान बेचें" : "Start Selling"}
                    </Link>
                  </Button>
                )}
              </div>

              {/* Compact Trust Pills */}
              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-border-DEFAULT dark:border-border-dark">
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text)]">
                  <ShieldCheck className="w-4 h-4 text-kridha-primary flex-shrink-0" />
                  <span>{hi ? "5% एडवांस बुकिंग" : "5% Advance Lock"}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text)]">
                  <KeyRound className="w-4 h-4 text-kridha-primary flex-shrink-0" />
                  <span>{hi ? "OTP से पिकअप" : "OTP Store Pickup"}</span>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-medium text-[var(--color-text)]">
                  <Store className="w-4 h-4 text-kridha-primary flex-shrink-0" />
                  <span>{hi ? "₹0 डिलीवरी चार्ज" : "₹0 Delivery Fee"}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Full-Height Matching Marketplace Showcase Card */}
          <div className="lg:col-span-6 flex">
            <div className="relative w-full h-full min-h-[380px] xl:min-h-[430px] rounded-2xl overflow-hidden border border-border-DEFAULT dark:border-border-dark shadow-lg bg-[var(--color-surface)] dark:bg-surface-dark">
              <Image
                src="/images/hero-marketplace.webp"
                alt={
                  hi
                    ? "ताज़ा बासमती चावल, सरसों तेल, दालें, मसाले और सब्ज़ियां"
                    : "Fresh wholesale Indian grocery staples including basmati rice, mustard oil, dal, spices, and produce"
                }
                fill
                priority
                sizes="(max-width: 1280px) 48vw, 620px"
                className="object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/15 to-black/25" />

              {/* Top Overlay Badges to Visually Balance Full-Height Card */}
              <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm text-gray-900 dark:text-white text-xs font-semibold shadow-sm">
                  <BadgeCheck className="w-3.5 h-3.5 text-kridha-primary" />
                  {hi ? "50+ वेरिफाइड दुकानदार" : "50+ Verified Local Suppliers"}
                </span>
                <span className="px-3 py-1 rounded-full bg-kridha-accent text-gray-950 text-xs font-bold shadow-sm">
                  {hi ? "0% अतिरिक्त मार्जिन" : "Direct Mandi Rates"}
                </span>
              </div>

              {/* Bottom Proof Bar */}
              <div className="absolute bottom-4 left-4 right-4 flex items-center justify-between gap-3">
                <div className="px-3.5 py-2 rounded-xl bg-white/95 dark:bg-gray-900/95 backdrop-blur-sm shadow-sm text-xs">
                  <p className="font-bold text-gray-900 dark:text-white">
                    {hi ? "थोक रेट स्लैब और ऑफर" : "Live Bulk Price Tiers & Deals"}
                  </p>
                  <p className="text-[11px] text-kridha-primary font-semibold mt-0.5">
                    {hi
                      ? "ज़्यादा मात्रा पर सीधी बचत · 1–50 किमी खोज"
                      : "Save more on larger quantities · 1–50 km radius"}
                  </p>
                </div>

                <Link
                  href="/products"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-kridha-primary hover:bg-kridha-primary-hover text-white text-xs font-semibold shadow-md flex-shrink-0 transition-colors"
                >
                  {hi ? "सारा सामान देखें" : "Explore Catalog"}
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
