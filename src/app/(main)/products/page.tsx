"use client";

/**
 * Buyer product catalog with URL-persisted multi-category filters (`?category=GRAINS,OIL`).
 *
 * Mobile UX (Amazon/Flipkart pattern):
 * - Ultra-compact sticky top bar (~82px total on phones) with a slim 3-way segmented bar:
 *   `Sort` | `Categories` toggle | `Filter` drawer button — keeping the product grid prominent.
 * - Zero `useEffect`: search debouncing runs cleanly via a ref timer inside the input handler.
 */

import { Suspense, useState, useRef, useMemo, useCallback } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useInfiniteQuery } from "@tanstack/react-query";
import {
  Search,
  SlidersHorizontal,
  MapPin,
  X,
  ChevronDown,
  Package2,
  WifiOff,
  RotateCcw,
  Check,
  ArrowUpDown,
  LayoutGrid,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { useGeolocation, GORAKHPUR_FALLBACK } from "@/hooks/useGeolocation";
import { ProductCard } from "@/components/product/ProductCard";

interface PriceTier {
  minQty: number;
  maxQty: number | null;
  pricePerUnit: number;
}
interface Product {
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
  priceTiers: PriceTier[];
  seller?: {
    id: string;
    storeName: string;
    reliabilityScore: number;
    sellerRating: number;
  };
}
interface Page {
  products: Product[];
  meta: { page: number; limit: number; total: number; hasMore: boolean };
}

interface FilterState {
  q: string;
  sortBy: "distance" | "price_asc" | "price_desc";
  categories: string[];
  minPrice?: string;
  maxPrice?: string;
  radius: number;
  isBranded: boolean;
  dealActive: boolean;
}

const DEFAULT_RADIUS = 25;

const CATEGORIES = [
  { v: "GRAINS", en: "Grains", hi: "अनाज" },
  { v: "FLOUR", en: "Flour", hi: "आटा" },
  { v: "OIL", en: "Oil", hi: "तेल" },
  { v: "PULSES", en: "Pulses", hi: "दालें" },
  { v: "DAIRY", en: "Dairy", hi: "डेयरी" },
  { v: "SPICES", en: "Spices", hi: "मसाले" },
  { v: "VEGETABLES", en: "Veggies", hi: "सब्जियां" },
  { v: "FRUITS", en: "Fruits", hi: "फल" },
  { v: "BEVERAGES", en: "Drinks", hi: "पेय" },
  { v: "OTHER", en: "Other", hi: "अन्य" },
];

const VALID_CATEGORY_SET = new Set(CATEGORIES.map((c) => c.v));

const SORT_OPTIONS: Array<{
  v: FilterState["sortBy"];
  en: string;
  hi: string;
  shortEn: string;
  shortHi: string;
}> = [
  {
    v: "distance",
    en: "Nearest First",
    hi: "नज़दीक पहले",
    shortEn: "Nearest",
    shortHi: "नज़दीक",
  },
  {
    v: "price_asc",
    en: "Price: Low to High",
    hi: "कम कीमत पहले",
    shortEn: "Price ↑",
    shortHi: "कम कीमत",
  },
  {
    v: "price_desc",
    en: "Price: High to Low",
    hi: "ज्यादा कीमत पहले",
    shortEn: "Price ↓",
    shortHi: "ज्यादा कीमत",
  },
];

const CAT_EMOJI: Record<string, string> = {
  GRAINS: "🌾",
  DAIRY: "🥛",
  OIL: "🫙",
  SPICES: "🌶️",
  VEGETABLES: "🥬",
  FRUITS: "🍎",
  PULSES: "🫘",
  FLOUR: "🌾",
  BEVERAGES: "🍵",
  OTHER: "📦",
};

function parseFiltersFromParams(sp: URLSearchParams): FilterState {
  const rawSort = sp.get("sortBy");
  const sortBy: FilterState["sortBy"] =
    rawSort === "price_asc" || rawSort === "price_desc" ? rawSort : "distance";
  const rawRadius = Number(sp.get("radius"));
  const radius =
    Number.isFinite(rawRadius) && rawRadius >= 1 && rawRadius <= 50
      ? rawRadius
      : DEFAULT_RADIUS;

  const rawCat = sp.get("category") ?? "";
  const categories = [
    ...new Set(
      rawCat
        .split(",")
        .map((c) => c.trim().toUpperCase())
        .filter((c) => VALID_CATEGORY_SET.has(c)),
    ),
  ];

  return {
    q: sp.get("q") ?? "",
    sortBy,
    categories,
    minPrice: sp.get("minPrice") || undefined,
    maxPrice: sp.get("maxPrice") || undefined,
    radius,
    isBranded: sp.get("isBranded") === "true",
    dealActive: sp.get("dealActive") === "true",
  };
}

function buildSearchParams(f: FilterState): string {
  const sp = new URLSearchParams();
  if (f.q.trim()) sp.set("q", f.q.trim());
  if (f.sortBy !== "distance") sp.set("sortBy", f.sortBy);
  if (f.categories.length > 0) sp.set("category", f.categories.join(","));
  if (f.minPrice) sp.set("minPrice", f.minPrice);
  if (f.maxPrice) sp.set("maxPrice", f.maxPrice);
  if (f.radius !== DEFAULT_RADIUS) sp.set("radius", String(f.radius));
  if (f.isBranded) sp.set("isBranded", "true");
  if (f.dealActive) sp.set("dealActive", "true");
  return sp.toString();
}

function SkeletonProduct() {
  return (
    <div className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-xl overflow-hidden animate-pulse">
      <div className="w-full aspect-[4/3] bg-gray-200 dark:bg-gray-700" />
      <div className="p-3.5 space-y-2.5">
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/3" />
        <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-4/5" />
        <div className="h-5 bg-gray-200 dark:bg-gray-700 rounded w-2/5 mt-2" />
        <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-full mt-2" />
      </div>
    </div>
  );
}

function FilterDrawer({
  filters,
  onPatch,
  onToggleCategory,
  onReset,
  onClose,
}: {
  filters: FilterState;
  onPatch: (patch: Partial<FilterState>) => void;
  onToggleCategory: (cat: string) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end">
      <div
        className="absolute inset-0 bg-black/45 backdrop-blur-[1px]"
        onClick={onClose}
      />
      <div className="relative w-full sm:w-96 max-h-[85vh] sm:max-h-screen bg-[var(--color-surface)] dark:bg-surface-dark rounded-t-2xl sm:rounded-none shadow-2xl flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border-DEFAULT dark:border-border-dark">
          <h3 className="font-bold text-base text-[var(--color-text)]">
            {hi ? "सामान फ़िल्टर करें" : "Filter Products"}
          </h3>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onReset}
              className="inline-flex items-center gap-1 text-xs font-semibold text-kridha-primary hover:underline"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              {hi ? "सभी रीसेट करें" : "Reset all"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={hi ? "बंद करें" : "Close filters"}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-5 space-y-6">
          {/* Multi-select Categories */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {hi ? "कैटेगरी (एक से ज़्यादा चुनें)" : "Categories (Multi-select)"}
              </p>
              {filters.categories.length > 0 && (
                <button
                  type="button"
                  onClick={() => onPatch({ categories: [] })}
                  className="text-xs text-kridha-primary hover:underline"
                >
                  {hi ? "हटाएं" : "Clear"}
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {CATEGORIES.map((c) => {
                const selected = filters.categories.includes(c.v);
                return (
                  <button
                    key={c.v}
                    type="button"
                    onClick={() => onToggleCategory(c.v)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                      selected
                        ? "bg-kridha-primary text-white border-kridha-primary"
                        : "bg-gray-50 dark:bg-gray-800/70 text-[var(--color-text)] border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary"
                    }`}
                  >
                    {selected ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <span>{CAT_EMOJI[c.v]}</span>
                    )}
                    {hi ? c.hi : c.en}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Price Range */}
          <div>
            <p className="text-sm font-semibold text-[var(--color-text)] mb-3">
              {hi ? "कीमत सीमा (₹ / यूनिट)" : "Price Range (₹ / unit)"}
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark mb-1 block">
                  {hi ? "कम से कम (₹)" : "Min (₹)"}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="0"
                  value={filters.minPrice ?? ""}
                  onChange={(e) =>
                    onPatch({ minPrice: e.target.value || undefined })
                  }
                  className="w-full px-3 py-2 border border-border-DEFAULT dark:border-border-dark rounded-lg bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-sm outline-none focus:border-kridha-primary"
                />
              </div>
              <div>
                <label className="text-xs text-muted-DEFAULT dark:text-muted-dark mb-1 block">
                  {hi ? "ज़्यादा से ज़्यादा (₹)" : "Max (₹)"}
                </label>
                <input
                  type="number"
                  min="0"
                  placeholder="5000"
                  value={filters.maxPrice ?? ""}
                  onChange={(e) =>
                    onPatch({ maxPrice: e.target.value || undefined })
                  }
                  className="w-full px-3 py-2 border border-border-DEFAULT dark:border-border-dark rounded-lg bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] text-sm outline-none focus:border-kridha-primary"
                />
              </div>
            </div>
          </div>

          {/* Distance Radius */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {hi ? "खोज दूरी (रेडियस)" : "Search Radius"}
              </p>
              <span className="text-xs font-bold text-kridha-primary">
                {hi ? `${filters.radius} किमी के भीतर` : `Within ${filters.radius} km`}
              </span>
            </div>
            <input
              type="range"
              min="5"
              max="50"
              step="5"
              value={filters.radius}
              onChange={(e) => onPatch({ radius: Number(e.target.value) })}
              className="w-full accent-kridha-primary"
            />
            <div className="flex justify-between text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
              <span>{hi ? "5 किमी" : "5 km"}</span>
              <span>{hi ? "25 किमी" : "25 km"}</span>
              <span>{hi ? "50 किमी" : "50 km"}</span>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-3 pt-2 border-t border-border-DEFAULT dark:border-border-dark">
            {(
              [
                {
                  key: "dealActive" as const,
                  label: hi ? "सिर्फ ऑफर वाला सामान" : "Active Deals Only",
                  sub: hi
                    ? "सिर्फ छूट वाला सामान दिखाएं"
                    : "Show products with live percentage discounts",
                },
                {
                  key: "isBranded" as const,
                  label: hi ? "सिर्फ ब्रांडेड सामान" : "Branded Products Only",
                  sub: hi
                    ? "सिर्फ ब्रांडेड थोक पैक दिखाएं"
                    : "Filter to branded wholesale packs",
                },
              ] as const
            ).map((item) => {
              const checked = filters[item.key];
              return (
                <div
                  key={item.key}
                  className="flex items-center justify-between gap-3 py-1"
                >
                  <div>
                    <p className="text-sm font-medium text-[var(--color-text)]">
                      {item.label}
                    </p>
                    <p className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                      {item.sub}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={checked}
                    aria-label={item.label}
                    onClick={() => onPatch({ [item.key]: !checked })}
                    className={`relative w-11 h-6 rounded-full transition-colors flex-shrink-0 ${
                      checked
                        ? "bg-kridha-primary"
                        : "bg-gray-300 dark:bg-gray-600"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all duration-150 ${
                        checked ? "left-[22px]" : "left-[2px]"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-border-DEFAULT dark:border-border-dark bg-gray-50 dark:bg-gray-900/40">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-lg bg-kridha-primary text-white text-sm font-semibold hover:bg-kridha-primary-hover transition-colors"
          >
            {hi ? "परिणाम देखें" : "Show Results"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ProductsCatalogContent() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const {
    lat,
    lng,
    source: geoSource,
    loading: geoLoading,
    error: geoError,
    requestGps,
    resetToDefault,
  } = useGeolocation();

  const filters = useMemo(
    () => parseFiltersFromParams(searchParams),
    [searchParams],
  );

  const [searchInput, setSearchInput] = useState(filters.q);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mobileCatsOpen, setMobileCatsOpen] = useState(false);
  const searchTimerRef = useRef<number | null>(null);

  const patchFilters = useCallback(
    (patch: Partial<FilterState>) => {
      const next: FilterState = { ...filters, ...patch };
      const qs = buildSearchParams(next);
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [filters, pathname, router],
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearchInput(value);
      if (searchTimerRef.current) {
        window.clearTimeout(searchTimerRef.current);
      }
      searchTimerRef.current = window.setTimeout(() => {
        patchFilters({ q: value });
      }, 350);
    },
    [patchFilters],
  );

  const toggleCategory = useCallback(
    (cat: string) => {
      const exists = filters.categories.includes(cat);
      const nextCategories = exists
        ? filters.categories.filter((c) => c !== cat)
        : [...filters.categories, cat];
      patchFilters({ categories: nextCategories });
    },
    [filters.categories, patchFilters],
  );

  const resetAll = useCallback(() => {
    if (searchTimerRef.current) {
      window.clearTimeout(searchTimerRef.current);
    }
    setSearchInput("");
    router.replace(pathname, { scroll: false });
  }, [pathname, router]);

  const effectiveLat = (lat ?? GORAKHPUR_FALLBACK.lat).toFixed(3);
  const effectiveLng = (lng ?? GORAKHPUR_FALLBACK.lng).toFixed(3);
  const categoryKey = [...filters.categories].sort().join(",");

  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isLoading,
    isError,
    refetch,
  } = useInfiniteQuery<Page>({
    queryKey: [
      "products-feed",
      filters.q,
      filters.sortBy,
      categoryKey,
      filters.minPrice,
      filters.maxPrice,
      filters.radius,
      filters.isBranded,
      filters.dealActive,
      effectiveLat,
      effectiveLng,
    ],
    queryFn: async ({ pageParam = 1 }) => {
      const p = new URLSearchParams({
        lat: effectiveLat,
        lng: effectiveLng,
        sortBy: filters.sortBy,
        page: String(pageParam),
        limit: "20",
        radius: String(filters.radius),
      });
      if (filters.q) p.set("q", filters.q);
      if (categoryKey) p.set("category", categoryKey);
      if (filters.minPrice) p.set("minPrice", String(Number(filters.minPrice)));
      if (filters.maxPrice) p.set("maxPrice", String(Number(filters.maxPrice)));
      if (filters.isBranded) p.set("isBranded", "true");
      if (filters.dealActive) p.set("dealActive", "true");
      const res = await api.get(`/products?${p}`);
      return res.data.data;
    },
    initialPageParam: 1,
    getNextPageParam: (last) =>
      last.meta.hasMore ? last.meta.page + 1 : undefined,
    staleTime: 60_000,
    gcTime: 5 * 60_000,
    retry: 1,
  });

  const products = data?.pages.flatMap((p) => p.products) ?? [];
  const totalCount = data?.pages[0]?.meta.total ?? 0;

  const activeChips: Array<{ id: string; label: string; onRemove: () => void }> =
    [];
  for (const catCode of filters.categories) {
    const cat = CATEGORIES.find((c) => c.v === catCode);
    activeChips.push({
      id: `cat-${catCode}`,
      label: cat ? (hi ? cat.hi : cat.en) : catCode,
      onRemove: () => toggleCategory(catCode),
    });
  }
  if (filters.minPrice || filters.maxPrice) {
    activeChips.push({
      id: "price",
      label: `₹${filters.minPrice ?? "0"} – ₹${filters.maxPrice ?? "∞"}`,
      onRemove: () => patchFilters({ minPrice: undefined, maxPrice: undefined }),
    });
  }
  if (filters.radius !== DEFAULT_RADIUS) {
    activeChips.push({
      id: "radius",
      label: hi
        ? `${filters.radius} किमी के भीतर`
        : `Within ${filters.radius} km`,
      onRemove: () => patchFilters({ radius: DEFAULT_RADIUS }),
    });
  }
  if (filters.dealActive) {
    activeChips.push({
      id: "deal",
      label: hi ? "केवल ऑफर" : "Deals Only",
      onRemove: () => patchFilters({ dealActive: false }),
    });
  }
  if (filters.isBranded) {
    activeChips.push({
      id: "branded",
      label: hi ? "केवल ब्रांडेड" : "Branded Only",
      onRemove: () => patchFilters({ isBranded: false }),
    });
  }

  return (
    <div className="min-h-screen bg-background-DEFAULT dark:bg-background-dark">
      {/* ── SEARCH & FILTER HEADER (Compact on smartphones, full on sm+) ────── */}
      <div className="sticky top-16 z-30 bg-[var(--color-surface)]/95 dark:bg-surface-dark/95 backdrop-blur-md border-b border-border-DEFAULT dark:border-border-dark">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2 sm:py-3 space-y-2">
          {/* Row 1: Search + Desktop Sort/Filters */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-DEFAULT dark:text-muted-dark" />
              <input
                type="search"
                value={searchInput}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder={
                  hi
                    ? "चावल, तेल, आटा, दाल खोजें..."
                    : "Search rice, oil, atta, dal..."
                }
                className="w-full pl-9 pr-8 py-1.5 sm:py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-gray-900/50 text-[var(--color-text)] text-xs sm:text-sm outline-none focus:border-kridha-primary focus:ring-2 focus:ring-kridha-primary/20"
              />
              {searchInput && (
                <button
                  type="button"
                  aria-label={hi ? "खोज साफ़ करें" : "Clear search"}
                  onClick={() => handleSearchChange("")}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-DEFAULT hover:text-[var(--color-text)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Desktop/Tablet Sort + Filters (hidden on < sm, replaced by compact Amazon/Flipkart bar below) */}
            <div className="hidden sm:flex items-center gap-2">
              <select
                aria-label={hi ? "सॉर्ट करें" : "Sort products"}
                value={filters.sortBy}
                onChange={(e) =>
                  patchFilters({
                    sortBy: e.target.value as FilterState["sortBy"],
                  })
                }
                className="px-3 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-xs sm:text-sm text-[var(--color-text)] font-medium outline-none focus:border-kridha-primary"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.v} value={opt.v}>
                    {hi ? opt.hi : opt.en}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setFilterOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs sm:text-sm font-semibold border transition-colors flex-shrink-0 ${
                  activeChips.length > 0
                    ? "bg-kridha-primary text-white border-kridha-primary"
                    : "bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary"
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{hi ? "फ़िल्टर" : "Filters"}</span>
                {activeChips.length > 0 && (
                  <span className="bg-white/25 text-white text-[11px] font-bold px-1.5 rounded-full">
                    {activeChips.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Mobile Amazon/Flipkart-Style Compact Segmented Bar (< sm only) */}
          <div className="sm:hidden grid grid-cols-3 divide-x divide-border-DEFAULT dark:divide-border-dark rounded-lg border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-gray-900/50 overflow-hidden">
            {/* Compact Sort */}
            <label className="relative flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-semibold text-[var(--color-text)] cursor-pointer">
              <ArrowUpDown className="w-3 h-3 text-kridha-primary flex-shrink-0" />
              <select
                aria-label={hi ? "सॉर्ट करें" : "Sort products"}
                value={filters.sortBy}
                onChange={(e) =>
                  patchFilters({
                    sortBy: e.target.value as FilterState["sortBy"],
                  })
                }
                className="bg-transparent text-[11px] font-semibold text-[var(--color-text)] outline-none max-w-full truncate cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.v} value={opt.v}>
                    {hi ? opt.shortHi : opt.shortEn}
                  </option>
                ))}
              </select>
            </label>

            {/* Collapsible Categories Toggle */}
            <button
              type="button"
              onClick={() => setMobileCatsOpen((o) => !o)}
              aria-expanded={mobileCatsOpen}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-semibold transition-colors ${
                mobileCatsOpen || filters.categories.length > 0
                  ? "text-kridha-primary bg-kridha-secondary/60 dark:bg-kridha-primary/15"
                  : "text-[var(--color-text)]"
              }`}
            >
              <LayoutGrid className="w-3 h-3 flex-shrink-0" />
              <span className="truncate">{hi ? "कैटेगरी" : "Category"}</span>
              {filters.categories.length > 0 && (
                <span className="bg-kridha-primary text-white text-[9px] font-bold px-1 rounded-full">
                  {filters.categories.length}
                </span>
              )}
              <ChevronDown
                className={`w-3 h-3 transition-transform ${
                  mobileCatsOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            {/* Filters Drawer Trigger */}
            <button
              type="button"
              onClick={() => setFilterOpen(true)}
              className={`flex items-center justify-center gap-1 py-1.5 px-1.5 text-[11px] font-semibold transition-colors ${
                activeChips.length > 0
                  ? "text-kridha-primary bg-kridha-secondary/60 dark:bg-kridha-primary/15"
                  : "text-[var(--color-text)]"
              }`}
            >
              <SlidersHorizontal className="w-3 h-3 flex-shrink-0" />
              <span>{hi ? "फ़िल्टर" : "Filter"}</span>
              {activeChips.length > 0 && (
                <span className="bg-kridha-primary text-white text-[9px] font-bold px-1 rounded-full">
                  {activeChips.length}
                </span>
              )}
            </button>
          </div>

          {/* Categories Strip: always visible on sm+, toggleable on mobile */}
          <div
            className={`${
              mobileCatsOpen ? "flex" : "hidden sm:flex"
            } flex-wrap items-center gap-1.5 pt-0.5`}
          >
            <button
              type="button"
              onClick={() => patchFilters({ categories: [] })}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold border transition-colors ${
                filters.categories.length === 0
                  ? "bg-kridha-primary text-white border-kridha-primary"
                  : "bg-gray-50 dark:bg-gray-800/70 text-[var(--color-text)] border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary"
              }`}
            >
              {hi ? "सभी" : "All"}
            </button>
            {CATEGORIES.map((c) => {
              const active = filters.categories.includes(c.v);
              return (
                <button
                  key={c.v}
                  type="button"
                  onClick={() => toggleCategory(c.v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium border transition-colors ${
                    active
                      ? "bg-kridha-primary text-white border-kridha-primary"
                      : "bg-gray-50 dark:bg-gray-800/70 text-[var(--color-text)] border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary"
                  }`}
                >
                  {active ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <span className="text-[11px]">{CAT_EMOJI[c.v]}</span>
                  )}
                  <span>{hi ? c.hi : c.en}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── FILTER DRAWER ────────────────────────────────────────────────────── */}
      {filterOpen && (
        <FilterDrawer
          filters={filters}
          onPatch={patchFilters}
          onToggleCategory={toggleCategory}
          onReset={() => {
            resetAll();
            setFilterOpen(false);
          }}
          onClose={() => setFilterOpen(false)}
        />
      )}

      {/* ── MAIN CATALOG ─────────────────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-5">
        {/* Status bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
          <div className="flex items-center gap-1.5 text-xs">
            {geoLoading ? (
              <span className="inline-flex items-center gap-1.5 text-muted-DEFAULT dark:text-muted-dark">
                <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
                {hi ? "लोकेशन खोजी जा रही है..." : "Detecting location..."}
              </span>
            ) : geoSource === "gps" ? (
              <span className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-medium">
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                  {hi
                    ? `आपकी लोकेशन (${filters.radius} किमी)`
                    : `Near you (${filters.radius} km)`}
                </span>
                <button
                  type="button"
                  onClick={resetToDefault}
                  className="text-amber-700 dark:text-amber-400 hover:underline"
                >
                  {hi ? "· गोरखपुर देखें" : "· Switch to Gorakhpur"}
                </button>
              </span>
            ) : (
              <span className="inline-flex items-center gap-2 font-medium">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                  <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                  {hi
                    ? `गोरखपुर, यूपी (${filters.radius} किमी)`
                    : `Gorakhpur, UP (${filters.radius} km)`}
                </span>
                <button
                  type="button"
                  onClick={requestGps}
                  className="text-amber-700 dark:text-amber-400 hover:underline"
                >
                  {geoError
                    ? hi
                      ? "· GPS फिर से देखें"
                      : "· Retry GPS"
                    : hi
                      ? "· मेरी GPS लोकेशन"
                      : "· Use my GPS"}
                </button>
              </span>
            )}
          </div>

          {!isLoading && (
            <p className="text-xs font-medium text-muted-DEFAULT dark:text-muted-dark">
              {hi
                ? `${totalCount.toLocaleString("en-IN")} सामान`
                : `${totalCount.toLocaleString("en-IN")} ${totalCount === 1 ? "product" : "products"}`}
              {filters.q ? ` · "${filters.q}"` : ""}
            </p>
          )}
        </div>

        {/* Active Filter Chips */}
        {(activeChips.length > 0 || filters.q) && (
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {activeChips.map((chip) => (
              <span
                key={chip.id}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary text-[11px] font-semibold border border-kridha-primary/25"
              >
                {chip.label}
                <button
                  type="button"
                  onClick={chip.onRemove}
                  aria-label={`Remove ${chip.label}`}
                  className="hover:opacity-75"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <button
              type="button"
              onClick={resetAll}
              className="text-xs font-semibold text-muted-DEFAULT hover:text-kridha-primary underline underline-offset-2 ml-1"
            >
              {hi ? "सभी हटाएं" : "Clear all"}
            </button>
          </div>
        )}

        {/* Error */}
        {isError && (
          <div className="flex flex-col items-center py-20 gap-3 text-center">
            <WifiOff className="w-10 h-10 text-muted-DEFAULT dark:text-muted-dark" />
            <p className="text-sm font-semibold text-[var(--color-text)]">
              {hi
                ? "सामान लोड नहीं हो पाया। कृपया इंटरनेट जाँचें।"
                : "Could not load products. Please check your connection."}
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="px-4 py-2 rounded-lg bg-kridha-primary text-white text-sm font-semibold hover:bg-kridha-primary-hover"
            >
              {hi ? "फिर से कोशिश करें" : "Retry"}
            </button>
          </div>
        )}

        {/* Product Grid */}
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5 lg:gap-4">
          {isLoading &&
            [...Array(10)].map((_, i) => <SkeletonProduct key={i} />)}
          {products.map((p) => (
            <ProductCard key={p.id} product={p} />
          ))}
          {isFetchingNextPage &&
            [...Array(4)].map((_, i) => <SkeletonProduct key={`more-${i}`} />)}
        </div>

        {/* Empty State */}
        {!isLoading && !isError && products.length === 0 && (
          <div className="flex flex-col items-center py-20 gap-3 text-center">
            <Package2 className="w-12 h-12 text-muted-DEFAULT dark:text-muted-dark" />
            <p className="text-base font-bold text-[var(--color-text)]">
              {hi ? "कोई सामान नहीं मिला" : "No matching products"}
            </p>
            <p className="text-sm text-muted-DEFAULT dark:text-muted-dark max-w-sm">
              {geoSource === "gps"
                ? hi
                  ? `आपकी GPS लोकेशन के ${filters.radius} किमी के भीतर अभी कोई सप्लायर नहीं है। Kridha अभी गोरखपुर, यूपी में लाइव है।`
                  : `No verified wholesalers found within ${filters.radius} km of your GPS location yet. Kridha is currently live in Gorakhpur, UP.`
                : hi
                  ? "दूरी सीमा बढ़ाएं या चुने गए फ़िल्टर हटाकर दोबारा खोजें।"
                  : "Try widening your distance radius or clearing active filters."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
              {geoSource === "gps" && (
                <button
                  type="button"
                  onClick={resetToDefault}
                  className="px-5 py-2.5 rounded-lg bg-kridha-primary text-white text-sm font-semibold hover:bg-kridha-primary-hover transition-colors"
                >
                  {hi ? "गोरखपुर मार्केटप्लेस देखें" : "Browse Gorakhpur Marketplace"}
                </button>
              )}
              {(activeChips.length > 0 || filters.q) && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="px-5 py-2.5 rounded-lg bg-kridha-primary text-white text-sm font-semibold hover:bg-kridha-primary-hover transition-colors"
                >
                  {hi ? "सभी फ़िल्टर रीसेट करें" : "Reset all filters"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Load more */}
        {hasNextPage && !isFetchingNextPage && (
          <div className="flex justify-center mt-8">
            <button
              type="button"
              onClick={() => void fetchNextPage()}
              className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg border-2 border-kridha-primary text-kridha-primary text-sm font-semibold hover:bg-kridha-secondary dark:hover:bg-kridha-primary/10 transition-colors"
            >
              <ChevronDown className="w-4 h-4" />
              {hi ? "और सामान देखें" : "Load More Products"}
            </button>
          </div>
        )}

        {!hasNextPage && products.length > 0 && !isLoading && (
          <p className="text-center text-xs text-muted-DEFAULT dark:text-muted-dark mt-8 py-4">
            {hi
              ? `सारा ${products.length} सामान दिखाया जा रहा है`
              : `Showing all ${products.length} products`}
          </p>
        )}
      </div>
    </div>
  );
}

export default function ProductsPage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-7xl mx-auto px-3 sm:px-6 py-6 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5 lg:gap-4">
          {[...Array(10)].map((_, i) => (
            <SkeletonProduct key={i} />
          ))}
        </div>
      }
    >
      <ProductsCatalogContent />
    </Suspense>
  );
}
