"use client";

/**
 * Mobile-First Shop-by-Category Grid (`src/components/home/ShopByCategory.tsx`).
 *
 * - Resolves every category icon through `resolveProductImages([], code)[0]` so all 10
 *   categories map strictly to verified local SVGs in `public/images/products/*.svg`
 *   (zero broken image URLs).
 * - Mobile (`< sm`): Compact 5-column × 2-row app-style tile grid (Blinkit/Flipkart pattern)
 *   showing all 10 categories cleanly without awkward clipping.
 */

import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useLangStore } from "@/stores/langStore";
import { resolveProductImages } from "@/lib/productImages";

const CATEGORY_CARDS = [
  { code: "GRAINS", en: "Grains", hi: "अनाज" },
  { code: "FLOUR", en: "Atta", hi: "आटा" },
  { code: "OIL", en: "Oil", hi: "तेल" },
  { code: "PULSES", en: "Dal", hi: "दालें" },
  { code: "SPICES", en: "Spices", hi: "मसाले" },
  { code: "DAIRY", en: "Dairy", hi: "डेयरी" },
  { code: "VEGETABLES", en: "Veggies", hi: "सब्ज़ी" },
  { code: "FRUITS", en: "Fruits", hi: "फल" },
  { code: "BEVERAGES", en: "Drinks", hi: "पेय" },
  { code: "OTHER", en: "Staples", hi: "अन्य" },
] as const;

export function ShopByCategory() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  return (
    <section className="bg-[var(--color-surface)] dark:bg-surface-dark border-b border-border-DEFAULT dark:border-border-dark py-5 sm:py-9">
      <div className="max-w-page mx-auto px-3.5 sm:px-page-x-md">
        <div className="flex items-center justify-between gap-3 mb-3.5 sm:mb-5">
          <div>
            <h2 className="text-base sm:text-xl font-bold text-[var(--color-text)]">
              {hi ? "कैटेगरी के हिसाब से चुनें" : "Shop by Category"}
            </h2>
            <p className="hidden sm:block text-sm text-muted-DEFAULT dark:text-muted-dark mt-0.5">
              {hi
                ? "किराना और रोज़मर्रा का थोक सामान एक क्लिक में खोजें"
                : "Jump straight into wholesale kirana staples near you"}
            </p>
          </div>
          <Link
            href="/products"
            className="inline-flex items-center gap-1 text-xs sm:text-sm font-semibold text-kridha-primary hover:underline flex-shrink-0"
          >
            {hi ? "सभी देखें" : "View All"}
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {/* 5x2 compact app grid on phones & tablets, 10x1 strip on desktop */}
        <div className="grid grid-cols-5 lg:grid-cols-10 gap-2 sm:gap-3">
          {CATEGORY_CARDS.map((cat) => {
            const imgSrc = resolveProductImages([], cat.code)[0];
            return (
              <Link
                key={cat.code}
                href={`/products?category=${cat.code}`}
                className="group flex flex-col items-center text-center p-1.5 sm:p-2.5 rounded-xl border border-border-DEFAULT/80 dark:border-border-dark bg-background-DEFAULT dark:bg-background-dark hover:border-kridha-primary hover:bg-kridha-secondary/40 dark:hover:bg-kridha-primary/10 transition-all"
              >
                <div className="relative w-11 h-11 sm:w-14 sm:h-14 rounded-xl overflow-hidden bg-white dark:bg-gray-900 border border-border-DEFAULT/50 dark:border-border-dark mb-1.5 flex-shrink-0">
                  <Image
                    src={imgSrc}
                    alt={hi ? cat.hi : cat.en}
                    fill
                    unoptimized
                    className="object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
                <span className="text-[11px] sm:text-xs font-semibold text-[var(--color-text)] group-hover:text-kridha-primary leading-tight truncate w-full">
                  {hi ? cat.hi : cat.en}
                </span>
              </Link>
            );
          })}
        </div>
      </div>
    </section>
  );
}
