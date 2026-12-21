"use client";

import Image from "next/image";
import Link from "next/link";
import { MapPin, Tag, Star, ShieldCheck } from "lucide-react";
import { useLangStore } from "@/stores/langStore";
import { applyDeal, calcUnitPrice } from "@/lib/pricing";
import { resolveProductImages } from "@/lib/productImages";

interface PriceTier {
  id?: string;
  productId?: string;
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

const CATEGORY_LABELS: Record<string, { en: string; hi: string }> = {
  GRAINS: { en: "Grains", hi: "अनाज" },
  FLOUR: { en: "Flour", hi: "आटा" },
  OIL: { en: "Oil", hi: "तेल" },
  PULSES: { en: "Pulses", hi: "दालें" },
  DAIRY: { en: "Dairy", hi: "डेयरी" },
  SPICES: { en: "Spices", hi: "मसाले" },
  VEGETABLES: { en: "Vegetables", hi: "सब्जियां" },
  FRUITS: { en: "Fruits", hi: "फल" },
  BEVERAGES: { en: "Beverages", hi: "पेय" },
  OTHER: { en: "Other", hi: "अन्य" },
};

const UNIT_HI: Record<string, string> = {
  KG: "किलो",
  GRAM: "ग्राम",
  LITRE: "लीटर",
  ML: "मिली",
  PIECE: "पीस",
  DOZEN: "दर्जन",
  PACKET: "पैकेट",
  BOX: "बॉक्स",
  BAG: "बोरी",
};

export function ProductCard({ product }: { product: Product }) {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const baseUnitPrice = product.priceTiers?.length
    ? calcUnitPrice(
        product.minOrderQuantity,
        product.priceTiers.map((t, i) => ({
          id: t.id ?? String(i),
          productId: t.productId ?? product.id,
          minQty: t.minQty,
          maxQty: t.maxQty,
          pricePerUnit: t.pricePerUnit,
        })),
      )
    : (product.min_price ?? 0);

  const hasDiscount =
    typeof product.dealDiscountPercent === "number" &&
    product.dealDiscountPercent > 0;
  const effectivePrice = hasDiscount
    ? applyDeal(baseUnitPrice, product.dealDiscountPercent)
    : baseUnitPrice;

  const hasBulkTiers = (product.priceTiers?.length ?? 0) > 1;
  const name = hi ? (product.nameHi ?? product.nameEn) : product.nameEn;
  const stars = product.seller?.sellerRating ?? 0;
  const isOutOfStock = product.available <= 0;
  const unitDisplay = hi
    ? (UNIT_HI[product.unit] ?? product.unit.toLowerCase())
    : product.unit.toLowerCase();
  const catLabel =
    CATEGORY_LABELS[product.category]?.[hi ? "hi" : "en"] ??
    product.category.toLowerCase();

  const images = resolveProductImages(
    product.imageUrls,
    product.category,
    product.id,
  );
  const heroSrc = images[0];

  return (
    <Link href={`/products/${product.id}`} className="group block h-full">
      <article className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-xl overflow-hidden hover:shadow-md hover:border-kridha-primary/50 transition-all duration-150 h-full flex flex-col">
        {/* Media */}
        <div className="relative w-full aspect-[4/3] bg-gray-100 dark:bg-gray-800/80 overflow-hidden flex-shrink-0">
          <Image
            src={heroSrc}
            alt={name}
            fill
            unoptimized={heroSrc.endsWith(".svg")}
            sizes="(max-width:640px) 50vw,(max-width:1024px) 33vw,20vw"
            className="object-cover group-hover:scale-[1.03] transition-transform duration-200"
          />

          {hasDiscount && (
            <div className="absolute top-2 left-2 inline-flex items-center gap-1 bg-red-600 text-white text-[11px] font-bold px-2 py-0.5 rounded-md shadow-sm">
              <Tag className="w-3 h-3" />
              {product.dealDiscountPercent}% {hi ? "छूट" : "OFF"}
            </div>
          )}

          {product.isBranded && (
            <div className="absolute top-2 right-2 bg-gray-900/75 text-white text-[10px] font-semibold px-2 py-0.5 rounded-md backdrop-blur-sm">
              {hi ? "ब्रांडेड" : "Branded"}
            </div>
          )}

          {isOutOfStock && (
            <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
              <span className="bg-white text-gray-900 text-xs font-bold px-3 py-1 rounded-full">
                {hi ? "स्टॉक समाप्त" : "Out of Stock"}
              </span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex flex-col flex-1 p-2.5 sm:p-3.5">
          <div className="flex items-center justify-between gap-1.5 text-[11px] text-muted-DEFAULT dark:text-muted-dark mb-1">
            <span className="font-medium truncate">{catLabel}</span>
            <span className="px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-[10px] font-medium flex-shrink-0">
              {hi
                ? `मिन. ${product.minOrderQuantity} ${unitDisplay}`
                : `Min ${product.minOrderQuantity} ${unitDisplay}`}
            </span>
          </div>

          <h3 className="font-semibold text-sm text-[var(--color-text)] group-hover:text-kridha-primary transition-colors line-clamp-2 leading-snug">
            {name}
          </h3>

          {/* Price */}
          <div className="mt-auto pt-3">
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <span className="text-lg font-bold text-kridha-primary">
                ₹{effectivePrice.toLocaleString("en-IN")}
              </span>
              {hasDiscount && baseUnitPrice > effectivePrice && (
                <span className="text-xs text-muted-DEFAULT dark:text-muted-dark line-through">
                  ₹{baseUnitPrice.toLocaleString("en-IN")}
                </span>
              )}
              <span className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                / {unitDisplay}
              </span>
            </div>
            {hasBulkTiers && (
              <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium mt-0.5">
                {hi ? "थोक छूट उपलब्ध" : "Bulk discounts available"}
              </p>
            )}
          </div>

          {/* Footer: Seller + Distance + Rating */}
          <div className="mt-3 pt-2.5 border-t border-border-DEFAULT dark:border-border-dark flex items-center justify-between gap-2 text-xs text-muted-DEFAULT dark:text-muted-dark">
            <span className="inline-flex items-center gap-1 truncate font-medium text-[var(--color-text)]/80">
              <ShieldCheck className="w-3.5 h-3.5 text-kridha-primary flex-shrink-0" />
              <span className="truncate">
                {product.seller?.storeName ?? product.city}
              </span>
            </span>
            <div className="flex items-center gap-2 flex-shrink-0">
              {stars > 0 && (
                <span className="inline-flex items-center gap-0.5 font-medium text-[var(--color-text)]">
                  <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                  {stars.toFixed(1)}
                </span>
              )}
              {product.distance_km > 0 && (
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="w-3 h-3" />
                  {product.distance_km.toFixed(1)} {hi ? "किमी" : "km"}
                </span>
              )}
            </div>
          </div>
        </div>
      </article>
    </Link>
  );
}
