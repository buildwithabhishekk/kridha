"use client";

import { use } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  MapPin,
  ShieldCheck,
  Star,
  Clock,
  Store,
  AlertCircle,
  Package,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { ProductCard } from "@/components/product/ProductCard";
import { Button } from "@/components/ui/Button";
import { DAYS_MAP } from "@/types/dashboard";

interface StorefrontData {
  seller: {
    id: string;
    storeName: string;
    ownerName: string;
    street: string;
    landmark: string | null;
    city: string;
    state: string;
    businessType: string;
    storeImages: Array<{ url: string; publicId: string }>;
    sellerRating: number;
    sellerRatingCount: number;
    reliabilityScore: number;
    memberSince: string;
  };
  pickupWindows: Array<{
    id: string;
    labelEn: string;
    labelHi: string;
    startTime: string;
    endTime: string;
    daysActive: number[];
  }>;
  products: Array<{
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
      id?: string;
      productId?: string;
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
  }>;
  reviews: Array<{
    id: string;
    rating: number;
    comment: string | null;
    createdAt: string;
    buyerName: string;
    product?: { nameEn: string; nameHi: string | null };
  }>;
}

export default function PublicSellerStorefrontPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const { data, isLoading, isError } = useQuery<StorefrontData>({
    queryKey: ["public-seller", id],
    queryFn: () => api.get(`/sellers/${id}`).then((r) => r.data.data),
    staleTime: 2 * 60 * 1000,
    retry: 1,
  });

  if (isLoading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="h-36 rounded-2xl bg-gray-200 dark:bg-gray-800 animate-pulse" />
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
          {[...Array(8)].map((_, i) => (
            <div
              key={i}
              className="aspect-[4/3] rounded-xl bg-gray-200 dark:bg-gray-800 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-muted-DEFAULT mx-auto" />
        <h1 className="text-xl font-bold text-[var(--color-text)]">
          {hi ? "स्टोर नहीं मिला" : "Store not found"}
        </h1>
        <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
          {hi
            ? "यह स्टोर अभी वेरिफाइड नहीं है या उपलब्ध नहीं है।"
            : "This store may not be verified yet or is currently unavailable."}
        </p>
        <Button variant="primary" asChild>
          <Link href="/products">
            {hi ? "सारा सामान देखें" : "Browse Products"}
          </Link>
        </Button>
      </div>
    );
  }

  const { seller, pickupWindows, products, reviews } = data;
  const images = Array.isArray(seller.storeImages) ? seller.storeImages : [];

  return (
    <div className="min-h-screen bg-background-DEFAULT dark:bg-background-dark">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-8">
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          {hi ? "सभी सामान पर वापस जाएं" : "Back to Products"}
        </Link>

        {/* Storefront Hero Card */}
        <section className="rounded-2xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark overflow-hidden">
          <div className="h-20 bg-gradient-to-r from-kridha-primary/25 via-kridha-secondary to-kridha-primary/10 dark:from-kridha-primary/25 dark:via-kridha-primary/10 dark:to-transparent" />
          <div className="px-5 sm:px-6 pb-6 -mt-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <div className="w-16 h-16 rounded-2xl border-4 border-[var(--color-surface)] dark:border-surface-dark bg-kridha-secondary dark:bg-kridha-primary/20 flex items-center justify-center text-kridha-primary font-bold text-2xl flex-shrink-0">
                {seller.storeName.charAt(0)}
              </div>
              <div className="pt-8">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
                    {seller.storeName}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {hi ? "वेरिफाइड दुकानदार" : "Verified Seller"}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark mt-1 flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>
                    {seller.street}
                    {seller.landmark ? `, ${seller.landmark}` : ""},{" "}
                    {seller.city}, {seller.state}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <div className="px-3 py-2 rounded-xl bg-background-DEFAULT dark:bg-gray-800/60 border border-border-DEFAULT dark:border-border-dark flex items-center gap-1.5">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                <span className="font-bold text-[var(--color-text)]">
                  {seller.sellerRating > 0
                    ? seller.sellerRating.toFixed(1)
                    : "New"}
                </span>
                {seller.sellerRatingCount > 0 && (
                  <span className="text-muted-DEFAULT">
                    ({seller.sellerRatingCount})
                  </span>
                )}
              </div>
              <div className="px-3 py-2 rounded-xl bg-background-DEFAULT dark:bg-gray-800/60 border border-border-DEFAULT dark:border-border-dark">
                <span className="font-bold text-kridha-primary">
                  {seller.reliabilityScore}%
                </span>{" "}
                <span className="text-muted-DEFAULT dark:text-muted-dark">
                  {hi ? "भरोसेमंद" : "Reliable"}
                </span>
              </div>
            </div>
          </div>

          {/* Store Photos */}
          {images.length > 0 && (
            <div className="px-5 sm:px-6 pb-5 flex gap-3 overflow-x-auto no-scrollbar">
              {images.map((img, i) => (
                <div
                  key={img.publicId ?? i}
                  className="relative w-36 h-24 rounded-xl overflow-hidden border border-border-DEFAULT dark:border-border-dark flex-shrink-0"
                >
                  <Image
                    src={img.url}
                    alt={`${seller.storeName} ${i + 1}`}
                    fill
                    className="object-cover"
                  />
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Pickup Windows */}
        {pickupWindows.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[var(--color-text)] flex items-center gap-2">
              <Clock className="w-4 h-4 text-kridha-primary" />
              {hi ? "पिकअप का समय (IST)" : "Store Pickup Windows (IST)"}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {pickupWindows.map((win) => (
                <div
                  key={win.id}
                  className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4"
                >
                  <p className="text-sm font-semibold text-[var(--color-text)]">
                    {hi ? win.labelHi : win.labelEn}
                  </p>
                  <p className="text-xs font-mono font-semibold text-kridha-primary mt-0.5">
                    {win.startTime} – {win.endTime} IST
                  </p>
                  <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
                    {win.daysActive
                      .map((d) => DAYS_MAP[d]?.[hi ? "hi" : "en"] ?? "")
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Store Products */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--color-text)] flex items-center gap-2">
              <Store className="w-4 h-4 text-kridha-primary" />
              {hi ? "उपलब्ध सामान" : "Available Products"} ({products.length})
            </h2>
          </div>

          {products.length === 0 ? (
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark py-12 text-center space-y-2">
              <Package className="w-9 h-9 text-muted-DEFAULT/50 mx-auto" />
              <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
                {hi
                  ? "इस दुकान पर अभी कोई सामान लिस्ट नहीं है।"
                  : "No active products listed by this store right now."}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
              {products.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          )}
        </section>

        {/* Recent Store Reviews */}
        {reviews.length > 0 && (
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[var(--color-text)]">
              {hi ? "ग्राहकों के रिव्यू" : "Recent Store Reviews"}
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {reviews.map((r) => (
                <div
                  key={r.id}
                  className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--color-text)]">
                      {r.buyerName}
                    </span>
                    <span className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                      {new Date(r.createdAt).toLocaleDateString(
                        hi ? "hi-IN" : "en-IN",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    </span>
                  </div>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        className={`w-3.5 h-3.5 ${
                          s <= r.rating
                            ? "fill-amber-400 text-amber-400"
                            : "text-gray-300 dark:text-gray-600"
                        }`}
                      />
                    ))}
                  </div>
                  {r.comment && (
                    <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                      {r.comment}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
