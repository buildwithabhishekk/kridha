"use client";

/**
 * Live E-Commerce Homepage Shelf (`src/components/home/LiveMarketplaceShowcase.tsx`).
 *
 * Uses existing `GET /api/products` endpoints (zero schema/migration changes, zero `useEffect`):
 * - Section 1: Today's Active Deals (`dealActive=true`)
 * - Section 2: Popular Wholesale Goods Near You with inline quick-filter category pills
 */

import { useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Flame, MapPin, ArrowRight, Sparkles } from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { useGeolocation, GORAKHPUR_FALLBACK } from "@/hooks/useGeolocation";
import { ProductCard } from "@/components/product/ProductCard";

interface FeedProduct {
  id: string;
  nameEn: string;
  nameHi: string | null;
  description: string | null;
  category: string;
  isBranded: boolean;
  unit: string;
  unitIncrement: number;
  minOrderQuantity: number;
  available: number;
  imageUrls: string[];
  blurHash: string | null;
  city: string;
  distance_km: number;
  min_price: number | null;
  dealDiscountPercent: number | null;
  dealExpiresAt: string | null;
  priceTiers: Array<{
    minQty: number;
    maxQty: number | null;
    pricePerUnit: number;
  }>;
  seller?: {
    id: string;
    storeName: string;
    reliabilityScore: number;
    sellerRating: number;
  };
}

const QUICK_TABS = [
  { code: "", en: "All", hi: "सभी" },
  { code: "GRAINS", en: "Grains", hi: "अनाज" },
  { code: "OIL", en: "Oil", hi: "तेल" },
  { code: "PULSES", en: "Pulses", hi: "दालें" },
  { code: "SPICES", en: "Spices", hi: "मसाले" },
  { code: "FLOUR", en: "Flour", hi: "आटा" },
] as const;

function ShelfSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 lg:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark overflow-hidden animate-pulse"
        >
          <div className="aspect-[4/3] bg-gray-200 dark:bg-gray-800" />
          <div className="p-3 space-y-2">
            <div className="h-3 bg-gray-200 dark:bg-gray-800 rounded w-1/3" />
            <div className="h-4 bg-gray-200 dark:bg-gray-800 rounded w-4/5" />
            <div className="h-5 bg-gray-200 dark:bg-gray-800 rounded w-2/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function LiveMarketplaceShowcase() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const { lat, lng } = useGeolocation();
  const [selectedCat, setSelectedCat] = useState("");

  const effectiveLat = (lat ?? GORAKHPUR_FALLBACK.lat).toFixed(3);
  const effectiveLng = (lng ?? GORAKHPUR_FALLBACK.lng).toFixed(3);

  const { data: deals = [], isLoading: dealsLoading } = useQuery<FeedProduct[]>(
    {
      queryKey: ["home-deals", effectiveLat, effectiveLng],
      queryFn: async () => {
        const params = new URLSearchParams({
          lat: effectiveLat,
          lng: effectiveLng,
          radius: "25",
          sortBy: "distance",
          dealActive: "true",
          page: "1",
          limit: "4",
        });
        const res = await api.get(`/products?${params}`);
        return res.data.data?.products ?? [];
      },
      staleTime: 60_000,
      retry: 1,
    },
  );

  const { data: nearby = [], isLoading: nearbyLoading } = useQuery<
    FeedProduct[]
  >({
    queryKey: ["home-nearby", effectiveLat, effectiveLng, selectedCat],
    queryFn: async () => {
      const params = new URLSearchParams({
        lat: effectiveLat,
        lng: effectiveLng,
        radius: "25",
        sortBy: "distance",
        page: "1",
        limit: "8",
      });
      if (selectedCat) params.set("category", selectedCat);
      const res = await api.get(`/products?${params}`);
      return res.data.data?.products ?? [];
    },
    staleTime: 60_000,
    retry: 1,
  });

  return (
    <div className="bg-background-DEFAULT dark:bg-background-dark">
      {/* ── SECTION A: TODAY'S HOT DEALS ───────────────────────────────────── */}
      {(dealsLoading || deals.length > 0) && (
        <section className="py-6 sm:py-10 lg:py-12 border-b border-border-DEFAULT dark:border-border-dark">
          <div className="max-w-page mx-auto px-3.5 sm:px-page-x-md space-y-4 sm:space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-red-600 dark:text-red-400 mb-1">
                  <Flame className="w-3.5 h-3.5" />
                  {hi ? "सीमित समय ऑफर" : "Limited-Time Wholesale Offers"}
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
                  {hi ? "आज के खास ऑफर" : "Today's Top Deals"}
                </h2>
              </div>
              <Link
                href="/products?dealActive=true"
                className="inline-flex items-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg border border-kridha-primary text-kridha-primary text-xs sm:text-sm font-semibold hover:bg-kridha-secondary dark:hover:bg-kridha-primary/15 transition-colors flex-shrink-0"
              >
                {hi ? "सभी ऑफर देखें" : "View All Deals"}
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>

            {dealsLoading ? (
              <ShelfSkeleton count={4} />
            ) : (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 lg:gap-4">
                {deals.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ── SECTION B: POPULAR NEAR YOU ────────────────────────────────────── */}
      <section className="py-6 sm:py-10 lg:py-12 border-b border-border-DEFAULT dark:border-border-dark">
        <div className="max-w-page mx-auto px-3.5 sm:px-page-x-md space-y-4 sm:space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-kridha-primary mb-1">
                <MapPin className="w-3.5 h-3.5" />
                {hi ? "25 किमी के भीतर उपलब्ध" : "Available Within 25 km"}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
                {hi ? "आपके पास का थोक सामान" : "Popular Wholesale Goods Near You"}
              </h2>
            </div>

            {/* Quick Category Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar">
              {QUICK_TABS.map((tab) => {
                const active = selectedCat === tab.code;
                return (
                  <button
                    key={tab.code || "ALL"}
                    type="button"
                    onClick={() => setSelectedCat(tab.code)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors flex-shrink-0 ${
                      active
                        ? "bg-kridha-primary text-white border-kridha-primary"
                        : "bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary"
                    }`}
                  >
                    {hi ? tab.hi : tab.en}
                  </button>
                );
              })}
            </div>
          </div>

          {nearbyLoading ? (
            <ShelfSkeleton count={8} />
          ) : nearby.length === 0 ? (
            <div className="rounded-2xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark py-12 px-4 text-center space-y-2">
              <Sparkles className="w-8 h-8 text-kridha-primary mx-auto opacity-80" />
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {hi
                  ? "इस कैटेगरी में अभी कोई सामान नहीं मिला"
                  : "No items found in this category nearby"}
              </p>
              <button
                type="button"
                onClick={() => setSelectedCat("")}
                className="text-xs font-semibold text-kridha-primary hover:underline"
              >
                {hi ? "सारा सामान देखें" : "Show all nearby goods"}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3.5 lg:gap-4">
              {nearby.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}

          <div className="flex justify-center pt-2">
            <Link
              href={selectedCat ? `/products?category=${selectedCat}` : "/products"}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-kridha-primary hover:bg-kridha-primary-hover text-white text-sm font-semibold shadow-btn-primary transition-colors"
            >
              {hi ? "पूरा मार्केटप्लेस देखें" : "Explore Full Marketplace"}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
