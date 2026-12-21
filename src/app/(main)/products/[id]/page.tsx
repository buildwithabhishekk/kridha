"use client";

/**
 * Product Detail Page (`/products/[id]`).
 *
 * - Always renders a high-clarity product image (uploaded Cloudinary photos or bespoke local commodity artwork).
 * - Interactive wholesale price tiers, numbered 1-2-3 order configuration, and real verified buyer reviews.
 * - Full natural Hindi & English localization synced with `useLangStore`.
 */

import { useState, useMemo, use, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Heart,
  ShoppingCart,
  ArrowLeft,
  Star,
  MapPin,
  ShieldCheck,
  Clock,
  Tag,
  Check,
  AlertCircle,
  CheckCircle2,
  Plus,
  Minus,
  Calendar,
  Store,
  Award,
  Share2,
  Package,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/Button";
import { ProductWithRelations } from "@/repo/product.repo";
import { applyDeal, calcAdvance, calcPlatformFee, calcUnitPrice, roundMoney } from "@/lib/pricing";
import { resolveProductImages } from "@/lib/productImages";
import { DAYS_MAP } from "@/types/dashboard";
import toast from "@/lib/toastNotifications";

interface CartPayload {
  productId: string;
  quantity: number;
  pickupWindowId: string;
  pickupDate: string;
}

interface ReviewItem {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  buyer?: { name: string };
  user?: { name: string } | null;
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

function DealCountdown({
  expiresAt,
  hi,
}: {
  expiresAt: Date | string;
  hi: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  const ms = new Date(expiresAt).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const urgent = h < 2;

  return (
    <div
      className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border ${
        urgent
          ? "bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-800 text-red-700 dark:text-red-300"
          : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300"
      }`}
    >
      <Clock className="w-3.5 h-3.5 flex-shrink-0" />
      <span>
        {hi ? "ऑफर समाप्त होने में: " : "Deal ends in "}
        {h >= 24
          ? hi
            ? `${Math.floor(h / 24)} दिन ${h % 24} घंटे`
            : `${Math.floor(h / 24)}d ${h % 24}h`
          : hi
            ? `${h} घंटे ${m} मिनट`
            : `${h}h ${m}m`}
      </span>
    </div>
  );
}

function getLocalTodayIso(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function getMaxDateIso(): string {
  const d = new Date();
  d.setDate(d.getDate() + 30);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isWindowExpiredToday(endTime: string, selectedDate: string): boolean {
  if (selectedDate !== getLocalTodayIso()) return false;
  const [endH, endM] = endTime.split(":").map(Number);
  const now = new Date();
  const windowEnd = new Date();
  windowEnd.setHours(endH, endM, 0, 0);
  return now >= windowEnd;
}

export default function ProductDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const { isLoggedIn } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();

  const [selectedImg, setSelectedImg] = useState(0);
  const [qty, setQty] = useState<number | null>(null);
  const [selectedWin, setSelectedWin] = useState("");
  const [pickupDate, setPickupDate] = useState(() => getLocalTodayIso());
  const [cartItemId, setCartItemId] = useState<string | null>(null);
  const [cartError, setCartError] = useState("");
  const [reviewPage, setReviewPage] = useState(1);

  const {
    data: product,
    isLoading: pLoad,
    isError,
  } = useQuery<ProductWithRelations>({
    queryKey: ["product-detail", id],
    queryFn: () => api.get(`/products/${id}`).then((r) => r.data.data),
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    retry: 1,
  });

  const { data: savedCheck } = useQuery<{
    isSaved: boolean;
    savedId: string | null;
  }>({
    queryKey: ["saved-check", id],
    queryFn: () =>
      api.get(`/saved?productId=${id}&type=FAVOURITE`).then((r) => ({
        isSaved: Boolean(r.data.data?.isSaved),
        savedId: r.data.data?.savedId ?? null,
      })),
    staleTime: 5 * 60 * 1000,
    enabled: Boolean(id && isLoggedIn),
  });

  const [favOverride, setFavOverride] = useState<{
    isSaved: boolean;
    savedId: string | null;
  } | null>(null);

  const isFaved = favOverride?.isSaved ?? savedCheck?.isSaved ?? false;
  const savedProductId =
    favOverride !== null ? favOverride.savedId : (savedCheck?.savedId ?? null);

  const { data: reviewData, isLoading: rLoad } = useQuery<{
    reviews: ReviewItem[];
    averageRating: number;
    totalCount: number;
    meta?: { hasMore: boolean };
  }>({
    queryKey: ["product-reviews", id, reviewPage],
    queryFn: () =>
      api
        .get(`/reviews?productId=${id}&page=${reviewPage}&limit=5`)
        .then((r) => r.data.data),
    staleTime: 2 * 60 * 1000,
    enabled: Boolean(id),
  });

  const minQty = product?.minOrderQuantity ?? 1;
  const stepQty = product?.unitIncrement ?? 1;
  const maxQty = Math.min(
    product?.available ?? minQty,
    product?.maxOrderQuantity ?? product?.available ?? minQty,
  );
  const effectiveQty = qty ?? minQty;
  const effectiveWin = selectedWin || product?.pickupWindows?.[0]?.id || "";

  const sortedTiers = useMemo(
    () =>
      [...(product?.priceTiers ?? [])].sort((a, b) => a.minQty - b.minQty),
    [product?.priceTiers],
  );

  // Snaps any clicked tier threshold UP to the nearest valid `minQty + k * stepQty` quantity
  function snapToValidStep(rawTarget: number): number {
    if (stepQty <= 0) return Math.min(maxQty, Math.max(minQty, rawTarget));
    const steps = Math.ceil(Math.max(0, rawTarget - minQty) / stepQty);
    const snapped = roundMoney(minQty + steps * stepQty);
    if (snapped <= maxQty) return snapped;
    const maxSteps = Math.floor(Math.max(0, maxQty - minQty) / stepQty);
    return roundMoney(minQty + maxSteps * stepQty);
  }

  const {
    baseUnitPrice,
    effectiveUnitPrice,
    totalPrice,
    advancePreview,
    platformFeePreview,
  } = useMemo(() => {
    if (!sortedTiers.length) {
      return {
        baseUnitPrice: 0,
        effectiveUnitPrice: 0,
        totalPrice: 0,
        advancePreview: 0,
        platformFeePreview: 0,
      };
    }
    const base = calcUnitPrice(effectiveQty, sortedTiers);
    const discounted = applyDeal(base, product?.dealDiscountPercent ?? null);
    const total = roundMoney(discounted * effectiveQty);
    return {
      baseUnitPrice: base,
      effectiveUnitPrice: discounted,
      totalPrice: total,
      advancePreview: calcAdvance(total),
      platformFeePreview: calcPlatformFee(total),
    };
  }, [sortedTiers, effectiveQty, product?.dealDiscountPercent]);

  const addToCart = useMutation({
    mutationFn: (item: CartPayload) => api.post("/cart", item),
    onSuccess: (res) => {
      setCartItemId(res.data.data?.id ?? "added");
      setCartError("");
      toast.success(hi ? "कार्ट में जोड़ा गया!" : "Added to cart!");
      qc.invalidateQueries({ queryKey: ["cart"] });
    },
    onError: (e) => {
      const ex = e as {
        response?: { status?: number; data?: { message?: string; code?: string } };
      };
      if (ex.response?.status === 401) {
        router.push(`/login?redirect=${encodeURIComponent(`/products/${id}`)}`);
        return;
      }
      const code = ex.response?.data?.code;
      if (code === "INVALID_QUANTITY") {
        setCartError(
          hi
            ? `कृपया ${minQty} ${unitLabel} से शुरू करके +${stepQty} ${unitLabel} के अंतराल में मात्रा चुनें।`
            : `Quantity must start at ${minQty} ${unitLabel} in steps of +${stepQty} ${unitLabel}.`,
        );
      } else if (code === "INSUFFICIENT_STOCK") {
        setCartError(
          hi
            ? "इतनी मात्रा में स्टॉक उपलब्ध नहीं है।"
            : "Not enough stock available for this quantity.",
        );
      } else if (code === "INVALID_PICKUP_DATE") {
        setCartError(
          hi
            ? "इस पिकअप स्लॉट के लिए चुनी गई तारीख उपलब्ध नहीं है। कृपया सक्रिय दिन चुनें।"
            : "Selected pickup date is not active for this window. Pick an available day.",
        );
      } else if (code === "WINDOW_UNAVAILABLE") {
        setCartError(
          hi
            ? "आज का यह पिकअप स्लॉट बंद हो चुका है। कृपया कल की तारीख या दूसरा स्लॉट चुनें।"
            : "This pickup window has already closed for today. Choose tomorrow or another slot.",
        );
      } else {
        setCartError(
          ex.response?.data?.message ??
            (hi ? "कार्ट में जोड़ने में त्रुटि हुई।" : "Could not add item to cart."),
        );
      }
    },
  });

  const toggleFav = useMutation({
    mutationFn: () => {
      if (!isLoggedIn) {
        router.push(`/login?redirect=${encodeURIComponent(`/products/${id}`)}`);
        return Promise.resolve(null);
      }
      if (isFaved && savedProductId) {
        return api.delete(`/saved/${savedProductId}`);
      }
      return api.post("/saved", { productId: id, type: "FAVOURITE" });
    },
    onSuccess: (res) => {
      if (!res) return;
      if (!isFaved) {
        setFavOverride({
          isSaved: true,
          savedId: res.data.data?.saved?.id ?? res.data.data?.id ?? null,
        });
        toast.success(hi ? "पसंदीदा में सहेजा गया" : "Saved to Favourites");
      } else {
        setFavOverride({ isSaved: false, savedId: null });
        toast.info(hi ? "पसंदीदा से हटाया गया" : "Removed from Favourites");
      }
      qc.invalidateQueries({ queryKey: ["saved-check", id] });
    },
  });

  async function handleShare() {
    const shareUrl = window.location.href;
    if (navigator.share) {
      await navigator
        .share({ title: product?.nameEn ?? "Kridha", url: shareUrl })
        .catch(() => {});
      return;
    }
    await navigator.clipboard.writeText(shareUrl).catch(() => {});
    toast.success(hi ? "सामान का लिंक कॉपी हो गया!" : "Product link copied!");
  }

  if (pLoad) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="h-5 w-36 bg-gray-200 dark:bg-gray-700 rounded animate-pulse" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 aspect-[4/3] bg-gray-200 dark:bg-gray-700 rounded-xl animate-pulse" />
          <div className="lg:col-span-7 space-y-4">
            {[...Array(5)].map((_, i) => (
              <div
                key={i}
                className="h-12 bg-gray-200 dark:bg-gray-700 rounded-xl animate-pulse"
              />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (isError || !product) {
    return (
      <div className="max-w-xl mx-auto px-4 py-24 text-center space-y-4">
        <AlertCircle className="w-12 h-12 text-muted-DEFAULT dark:text-muted-dark mx-auto" />
        <h1 className="text-xl font-bold text-[var(--color-text)]">
          {hi ? "सामान नहीं मिला" : "Product not found"}
        </h1>
        <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
          {hi
            ? "यह सामान हटा दिया गया है या अभी उपलब्ध नहीं है।"
            : "This listing may have been removed or is no longer active."}
        </p>
        <Button variant="primary" asChild>
          <Link href="/products">
            {hi ? "सभी सामान पर वापस जाएं" : "Back to Products"}
          </Link>
        </Button>
      </div>
    );
  }

  const name = hi ? (product.nameHi ?? product.nameEn) : product.nameEn;
  const hasDiscount =
    typeof product.dealDiscountPercent === "number" &&
    product.dealDiscountPercent > 0;
  const isOutOfStock = product.available <= 0;
  const reviews = reviewData?.reviews ?? [];
  const reviewCount = reviewData?.totalCount ?? 0;
  const avgRating = reviewData?.averageRating ?? 0;
  const unitLabel = hi
    ? (UNIT_HI[product.unit] ?? product.unit.toLowerCase())
    : product.unit.toLowerCase();
  const catLabel =
    CATEGORY_LABELS[product.category]?.[hi ? "hi" : "en"] ?? product.category;

  const galleryImages = resolveProductImages(
    product.imageUrls,
    product.category,
    product.id,
  );
  const activeImage = galleryImages[selectedImg] ?? galleryImages[0];

  return (
    <div className="min-h-screen bg-background-DEFAULT dark:bg-background-dark">
      <div className="max-w-6xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-6 sm:space-y-8">
        {/* Breadcrumb */}
        <div className="flex items-center justify-between gap-4">
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            {hi ? "सभी सामान पर वापस जाएं" : "Back to Products"}
          </Link>
          <button
            type="button"
            onClick={() => void handleShare()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-xs font-medium text-[var(--color-text)] hover:border-kridha-primary transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            {hi ? "शेयर करें" : "Share"}
          </button>
        </div>

        {/* Responsive E-Commerce Grid:
            Mobile: Gallery -> Buy Box (Title, Price, Tiers, Add to Cart) -> Specs & Seller
            Desktop (lg+): Left 5 cols (Gallery + Specs + Seller) | Right 7 cols (Buy Box) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-8 items-start">
          {/* ── 1. GALLERY (Mobile: top | Desktop: left top) ─────────────── */}
          <div className="order-1 lg:col-span-5 space-y-3">
            {/* Primary Media Card */}
            <div className="relative rounded-xl overflow-hidden border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark aspect-[4/3]">
              <Image
                src={activeImage}
                alt={name}
                fill
                unoptimized={activeImage.endsWith(".svg")}
                sizes="(max-width:1024px) 100vw, 42vw"
                className="object-cover"
                priority
              />

              {hasDiscount && (
                <div className="absolute top-3 left-3 inline-flex items-center gap-1 bg-red-600 text-white px-2.5 py-1 rounded-md text-xs font-bold shadow">
                  <Tag className="w-3.5 h-3.5" />
                  {product.dealDiscountPercent}% {hi ? "छूट" : "OFF"}
                </div>
              )}

              {product.isBranded && (
                <div className="absolute top-3 right-3 inline-flex items-center gap-1 bg-gray-900/80 text-white px-2.5 py-1 rounded-md text-xs font-semibold">
                  <Award className="w-3.5 h-3.5" />
                  {hi ? "ब्रांडेड" : "Branded"}
                </div>
              )}

              {isOutOfStock && (
                <div className="absolute inset-0 bg-black/55 flex items-center justify-center">
                  <span className="bg-white text-gray-900 font-bold px-4 py-1.5 rounded-full text-sm">
                    {hi ? "स्टॉक समाप्त" : "Out of Stock"}
                  </span>
                </div>
              )}
            </div>

            {/* Thumbnails */}
            {galleryImages.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1 no-scrollbar">
                {galleryImages.map((src, i) => (
                  <button
                    key={src}
                    type="button"
                    onClick={() => setSelectedImg(i)}
                    className={`relative w-20 h-16 rounded-lg overflow-hidden flex-shrink-0 border-2 transition-colors ${
                      i === selectedImg
                        ? "border-kridha-primary"
                        : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  >
                    <Image
                      src={src}
                      alt={`${name} ${i + 1}`}
                      fill
                      unoptimized={src.endsWith(".svg")}
                      className="object-cover"
                    />
                  </button>
                ))}
              </div>
            )}

          </div>

          {/* ── 3. SPECS & SUPPLIER (Mobile: below Buy Box | Desktop: left col below gallery) */}
          <div className="order-3 lg:col-span-5 space-y-4">
            {/* Specifications & Description Card */}
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 sm:p-5 space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--color-text)]">
                <Package className="w-4 h-4 text-kridha-primary" />
                {hi ? "सामान की जानकारी" : "Product Specifications"}
              </div>
              {product.description && (
                <p className="text-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                  {product.description}
                </p>
              )}
              <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-border-DEFAULT dark:border-border-dark text-xs">
                <div className="bg-background-DEFAULT dark:bg-gray-800/60 rounded-lg p-3">
                  <dt className="text-muted-DEFAULT dark:text-muted-dark">
                    {hi ? "यूनिट" : "Unit"}
                  </dt>
                  <dd className="font-semibold text-[var(--color-text)] mt-0.5">
                    {unitLabel}
                  </dd>
                </div>
                <div className="bg-background-DEFAULT dark:bg-gray-800/60 rounded-lg p-3">
                  <dt className="text-muted-DEFAULT dark:text-muted-dark">
                    {hi ? "कम से कम ऑर्डर" : "Minimum Order"}
                  </dt>
                  <dd className="font-semibold text-[var(--color-text)] mt-0.5">
                    {product.minOrderQuantity} {unitLabel}
                  </dd>
                </div>
                <div className="bg-background-DEFAULT dark:bg-gray-800/60 rounded-lg p-3">
                  <dt className="text-muted-DEFAULT dark:text-muted-dark">
                    {hi ? "बढ़ाने का स्टेप" : "Order Step"}
                  </dt>
                  <dd className="font-semibold text-[var(--color-text)] mt-0.5">
                    +{product.unitIncrement} {unitLabel}
                  </dd>
                </div>
                <div className="bg-background-DEFAULT dark:bg-gray-800/60 rounded-lg p-3">
                  <dt className="text-muted-DEFAULT dark:text-muted-dark">
                    {hi ? "उपलब्ध स्टॉक" : "Available Stock"}
                  </dt>
                  <dd className="font-semibold text-emerald-700 dark:text-emerald-400 mt-0.5">
                    {product.available.toLocaleString("en-IN")} {unitLabel}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Verified Supplier Card */}
            {product.seller && (
              <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-lg bg-kridha-secondary dark:bg-kridha-primary/15 flex items-center justify-center font-bold text-kridha-primary text-lg flex-shrink-0">
                  {product.seller.storeName.charAt(0)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Store className="w-3.5 h-3.5 text-kridha-primary flex-shrink-0" />
                      <p className="font-semibold text-sm text-[var(--color-text)] truncate">
                        {product.seller.storeName}
                      </p>
                    </div>
                    <Link
                      href={`/sellers/${product.seller.id}`}
                      className="text-xs font-semibold text-kridha-primary hover:underline flex-shrink-0"
                    >
                      {hi ? "दुकान देखें →" : "View Store →"}
                    </Link>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                    <span className="inline-flex items-center gap-1">
                      <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                      {product.seller.sellerRating.toFixed(1)}{" "}
                      {hi ? "रेटिंग" : "rating"}
                    </span>
                    <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-medium">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {product.seller.reliabilityScore}%{" "}
                      {hi ? "भरोसेमंद" : "reliable"}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {product.city}
                    </span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* ── 2. BUY BOX (Mobile: immediately below image | Desktop: right 7 cols) */}
          <div className="order-2 lg:col-span-7 lg:row-span-2 lg:col-start-6 lg:row-start-1 space-y-4 sm:space-y-5">
            {/* Title & Meta */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="px-2.5 py-0.5 rounded-md bg-kridha-secondary dark:bg-kridha-primary/15 text-kridha-primary font-semibold">
                  {catLabel}
                </span>
                <span className="inline-flex items-center gap-1 text-muted-DEFAULT dark:text-muted-dark">
                  <MapPin className="w-3.5 h-3.5" />
                  {product.city}
                </span>
                {reviewCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-[var(--color-text)]">
                    <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                    {avgRating.toFixed(1)} ({reviewCount})
                  </span>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[var(--color-text)] tracking-tight">
                {name}
              </h1>
              {product.nameHi && !hi && (
                <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
                  {product.nameHi}
                </p>
              )}
              {product.nameEn && hi && product.nameHi && (
                <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
                  {product.nameEn}
                </p>
              )}
              {product.dealExpiresAt && (
                <div className="pt-1">
                  <DealCountdown expiresAt={product.dealExpiresAt} hi={hi} />
                </div>
              )}
            </div>

            {/* Pricing + Bulk Tiers Card */}
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3.5">
                <div>
                  <p className="text-xs font-medium text-muted-DEFAULT dark:text-muted-dark mb-0.5">
                    {hi ? "आज का भाव (प्रति यूनिट)" : "Current Unit Rate"}
                  </p>
                  <div className="flex items-baseline gap-2 flex-wrap">
                    <span className="text-2xl sm:text-3xl font-bold text-kridha-primary">
                      ₹{effectiveUnitPrice.toLocaleString("en-IN")}
                    </span>
                    {hasDiscount && baseUnitPrice > effectiveUnitPrice && (
                      <span className="text-sm sm:text-base line-through text-muted-DEFAULT dark:text-muted-dark">
                        ₹{baseUnitPrice.toLocaleString("en-IN")}
                      </span>
                    )}
                    <span className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark">
                      / {unitLabel}
                    </span>
                  </div>
                </div>

                {/* Full-width balanced summary box on mobile, compact right-aligned on sm+ */}
                <div className="w-full sm:w-auto sm:min-w-[230px] bg-background-DEFAULT dark:bg-gray-800/60 px-3.5 py-2.5 rounded-lg border border-border-DEFAULT dark:border-border-dark space-y-1">
                  <div className="flex items-center justify-between gap-4">
                    <span className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                      {hi
                        ? `कुल (${effectiveQty} ${unitLabel})`
                        : `Subtotal (${effectiveQty} ${unitLabel})`}
                    </span>
                    <span className="text-base font-bold text-[var(--color-text)]">
                      ₹{totalPrice.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-[11px]">
                    <span className="text-kridha-primary font-medium">
                      {hi ? "बुकिंग एडवांस" : "Booking Advance"}
                    </span>
                    <span className="font-semibold text-kridha-primary">
                      ₹{advancePreview.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-4 text-[11px] text-muted-DEFAULT dark:text-muted-dark">
                    <span>
                      {hi ? "प्लेटफॉर्म चार्ज (2%, शामिल)" : "Platform fee (2%, incl.)"}
                    </span>
                    <span>₹{platformFeePreview.toLocaleString("en-IN")}</span>
                  </div>
                </div>
              </div>

              {/* Bulk Price Tiers */}
              {sortedTiers.length > 0 && (
                <div className="pt-4 border-t border-border-DEFAULT dark:border-border-dark">
                  <p className="text-xs font-semibold uppercase tracking-wider text-muted-DEFAULT dark:text-muted-dark mb-2.5">
                    {hi ? "थोक रेट स्लैब" : "Wholesale Price Tiers"}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {sortedTiers.map((tier) => {
                      const tierEffective = applyDeal(
                        tier.pricePerUnit,
                        product.dealDiscountPercent ?? null,
                      );
                      const isActive =
                        effectiveQty >= tier.minQty &&
                        (tier.maxQty == null || effectiveQty <= tier.maxQty);
                      return (
                        <button
                          key={tier.id}
                          type="button"
                          onClick={() => {
                            setQty(snapToValidStep(tier.minQty));
                            setCartItemId(null);
                            setCartError("");
                          }}
                          className={`text-left p-3 rounded-lg border transition-colors ${
                            isActive
                              ? "border-kridha-primary bg-kridha-secondary/60 dark:bg-kridha-primary/15"
                              : "border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary/50"
                          }`}
                        >
                          <p className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                            {tier.maxQty
                              ? `${tier.minQty}–${tier.maxQty} ${unitLabel}`
                              : `${tier.minQty}+ ${unitLabel}`}
                          </p>
                          <p
                            className={`text-sm font-bold mt-0.5 ${
                              isActive
                                ? "text-kridha-primary"
                                : "text-[var(--color-text)]"
                            }`}
                          >
                            ₹{tierEffective.toLocaleString("en-IN")}
                            <span className="text-xs font-normal text-muted-DEFAULT">
                              /{unitLabel}
                            </span>
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Order Configuration Card */}
            <div className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-4 sm:p-5 space-y-4 sm:space-y-5">
              {/* Step 1: Quantity */}
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-[var(--color-text)]">
                    {hi ? "1. कितना लेना है" : "1. Select Quantity"}
                  </p>
                  <p className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                    {hi
                      ? `कम से कम ${minQty} ${unitLabel} · स्टेप +${stepQty} ${unitLabel}`
                      : `Min ${minQty} ${unitLabel} · Step +${stepQty} ${unitLabel}`}
                  </p>
                </div>
                <div className="inline-flex items-center rounded-lg border border-border-DEFAULT dark:border-border-dark overflow-hidden">
                  <button
                    type="button"
                    aria-label={hi ? "मात्रा घटाएं" : "Decrease quantity"}
                    disabled={effectiveQty <= minQty || isOutOfStock}
                    onClick={() => {
                      setQty(Math.max(minQty, effectiveQty - stepQty));
                      setCartItemId(null);
                      setCartError("");
                    }}
                    className="w-10 h-10 flex items-center justify-center bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <div className="px-3 h-10 flex items-center justify-center text-xs sm:text-sm font-bold text-[var(--color-text)] min-w-[76px] sm:min-w-[92px]">
                    {effectiveQty} {unitLabel}
                  </div>
                  <button
                    type="button"
                    aria-label={hi ? "मात्रा बढ़ाएं" : "Increase quantity"}
                    disabled={effectiveQty >= maxQty || isOutOfStock}
                    onClick={() => {
                      setQty(Math.min(maxQty, effectiveQty + stepQty));
                      setCartItemId(null);
                      setCartError("");
                    }}
                    className="w-10 h-10 flex items-center justify-center bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Step 2: Pickup Date */}
              <div className="pt-4 border-t border-border-DEFAULT dark:border-border-dark">
                <label
                  htmlFor="pickup-date"
                  className="text-sm font-semibold text-[var(--color-text)] mb-2 flex items-center gap-1.5"
                >
                  <Calendar className="w-4 h-4 text-kridha-primary" />
                  {hi ? "2. पिकअप की तारीख चुनें" : "2. Choose Pickup Date"}
                </label>
                <input
                  id="pickup-date"
                  type="date"
                  value={pickupDate}
                  min={getLocalTodayIso()}
                  max={getMaxDateIso()}
                  onChange={(e) => {
                    setPickupDate(e.target.value);
                    setCartItemId(null);
                    setCartError("");
                  }}
                  className="w-full sm:w-64 px-3.5 py-2.5 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-gray-900/50 text-sm text-[var(--color-text)] outline-none focus:border-kridha-primary focus:ring-2 focus:ring-kridha-primary/20"
                />
              </div>

              {/* Step 3: Pickup Window Cards */}
              {(product.pickupWindows?.length ?? 0) > 0 && (
                <div className="pt-4 border-t border-border-DEFAULT dark:border-border-dark">
                  <p className="text-sm font-semibold text-[var(--color-text)] mb-2.5 flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-kridha-primary" />
                    {hi
                      ? "3. पिकअप का समय चुनें (IST)"
                      : "3. Choose Pickup Time Slot (IST)"}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {product.pickupWindows!.map((win) => {
                      const expired = isWindowExpiredToday(
                        win.endTime,
                        pickupDate,
                      );
                      const selected = effectiveWin === win.id;
                      return (
                        <button
                          key={win.id}
                          type="button"
                          disabled={expired}
                          onClick={() => {
                            setSelectedWin(win.id);
                            setCartItemId(null);
                            setCartError("");
                          }}
                          className={`text-left p-3.5 rounded-lg border transition-colors ${
                            selected && !expired
                              ? "border-kridha-primary bg-kridha-secondary/60 dark:bg-kridha-primary/15"
                              : "border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary/50"
                          } ${expired ? "opacity-45 cursor-not-allowed" : ""}`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-[var(--color-text)]">
                              {hi ? win.labelHi : win.labelEn}
                            </span>
                            {selected && !expired && (
                              <span className="w-5 h-5 rounded-full bg-kridha-primary text-white flex items-center justify-center">
                                <Check className="w-3 h-3" />
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono text-kridha-primary font-semibold mt-0.5">
                            {win.startTime} – {win.endTime} IST
                            {expired
                              ? hi
                                ? " (आज बंद)"
                                : " (Closed today)"
                              : ""}
                          </p>
                          <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
                            {win.daysActive
                              .map(
                                (d) =>
                                  DAYS_MAP[d]?.[hi ? "hi" : "en"] ?? "",
                              )
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Errors & Action Buttons */}
              <div className="pt-4 border-t border-border-DEFAULT dark:border-border-dark space-y-3">
                {cartError && (
                  <div className="flex items-start gap-2 px-3.5 py-2.5 rounded-lg bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs font-medium">
                    <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                    <span>{cartError}</span>
                  </div>
                )}

                {cartItemId ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 text-sm font-semibold">
                      <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                      {hi
                        ? "कार्ट में जोड़ा गया — चेकआउट के लिए तैयार"
                        : "Added to your cart — ready for checkout"}
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <Button variant="primary" size="lg" className="flex-1" asChild>
                        <Link
                          href="/profile/cart"
                          className="inline-flex items-center gap-2"
                        >
                          <ShoppingCart className="w-4 h-4" />
                          {hi ? "कार्ट और चेकआउट पर जाएं" : "Go to Cart & Checkout"}
                        </Link>
                      </Button>
                      <Button
                        variant="outline"
                        size="lg"
                        onClick={() => setCartItemId(null)}
                      >
                        {hi ? "और जोड़ें" : "Add More"}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <Button
                      variant="primary"
                      size="lg"
                      className="flex-1"
                      loading={addToCart.isPending}
                      disabled={
                        isOutOfStock ||
                        !effectiveWin ||
                        !pickupDate ||
                        addToCart.isPending
                      }
                      onClick={() => {
                        setCartError("");
                        addToCart.mutate({
                          productId: id,
                          quantity: effectiveQty,
                          pickupWindowId: effectiveWin,
                          pickupDate,
                        });
                      }}
                    >
                      <ShoppingCart className="w-4 h-4 mr-2" />
                      {isOutOfStock
                        ? hi
                          ? "स्टॉक समाप्त"
                          : "Out of Stock"
                        : hi
                          ? `कार्ट में जोड़ें · ₹${totalPrice.toLocaleString("en-IN")}`
                          : `Add to Cart · ₹${totalPrice.toLocaleString("en-IN")}`}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      disabled={toggleFav.isPending}
                      onClick={() => toggleFav.mutate()}
                      className={
                        isFaved
                          ? "border-red-300 text-red-600 bg-red-50/60 dark:bg-red-950/20"
                          : ""
                      }
                    >
                      <Heart
                        className={`w-4 h-4 mr-2 ${isFaved ? "fill-current" : ""}`}
                      />
                      {isFaved
                        ? hi
                          ? "सहेजा गया"
                          : "Saved"
                        : hi
                          ? "सहेजें"
                          : "Save"}
                    </Button>
                  </div>
                )}

                <p className="text-xs text-muted-DEFAULT dark:text-muted-dark text-center sm:text-left">
                  {hi
                    ? "ऑनलाइन केवल छोटा बुकिंग एडवांस दें। दुकान पर सामान जाँचने के बाद ही बाकी राशि चुकाएं।"
                    : "Pay only the booking advance online. Inspect goods at the store and pay the remaining balance at pickup."}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* ── REAL CUSTOMER REVIEWS ──────────────────────────────────────────── */}
        <section className="rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-lg font-bold text-[var(--color-text)]">
                {hi ? "ग्राहकों के रिव्यू" : "Verified Buyer Reviews"}
              </h2>
              <p className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                {hi
                  ? "सिर्फ पिकअप पूरा करने वाले ग्राहक ही रिव्यू लिख सकते हैं।"
                  : "Only buyers who completed pickup can leave a review."}
              </p>
            </div>
            {reviewCount > 0 && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 text-sm font-bold">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                {avgRating.toFixed(1)} · {reviewCount}{" "}
                {hi ? "रिव्यू" : reviewCount === 1 ? "review" : "reviews"}
              </div>
            )}
          </div>

          {rLoad ? (
            <div className="space-y-3">
              {[...Array(2)].map((_, i) => (
                <div
                  key={i}
                  className="h-20 rounded-lg bg-gray-100 dark:bg-gray-800 animate-pulse"
                />
              ))}
            </div>
          ) : reviews.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <Star className="w-8 h-8 text-muted-DEFAULT/50 mx-auto" />
              <p className="text-sm font-semibold text-[var(--color-text)]">
                {hi
                  ? "इस सामान के लिए अभी कोई रिव्यू नहीं है"
                  : "No reviews yet for this product"}
              </p>
              <p className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                {hi
                  ? "पिकअप ऑर्डर पूरा करने के बाद अपनी गुणवत्ता रेटिंग साझा करें।"
                  : "Complete a pickup order to share your quality rating."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {reviews.map((r) => {
                const reviewerName =
                  r.buyer?.name ??
                  r.user?.name ??
                  (hi ? "वेरिफाइड ग्राहक" : "Verified Buyer");
                return (
                  <div
                    key={r.id}
                    className="p-4 rounded-lg border border-border-DEFAULT dark:border-border-dark bg-background-DEFAULT dark:bg-gray-900/40"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <span className="text-sm font-semibold text-[var(--color-text)]">
                        {reviewerName}
                      </span>
                      <span className="text-xs text-muted-DEFAULT dark:text-muted-dark">
                        {new Date(r.createdAt).toLocaleDateString(
                          hi ? "hi-IN" : "en-IN",
                          { day: "numeric", month: "short", year: "numeric" },
                        )}
                      </span>
                    </div>
                    <div className="flex items-center gap-0.5 mb-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          className={`w-3.5 h-3.5 ${
                            star <= r.rating
                              ? "fill-amber-400 text-amber-400"
                              : "text-gray-300 dark:text-gray-600"
                          }`}
                        />
                      ))}
                    </div>
                    {r.comment && (
                      <p className="text-sm text-muted-DEFAULT dark:text-muted-dark leading-relaxed">
                        {r.comment}
                      </p>
                    )}
                  </div>
                );
              })}

              {(reviewPage > 1 || reviewData?.meta?.hasMore) && (
                <div className="flex justify-center gap-3 pt-2">
                  {reviewPage > 1 && (
                    <button
                      type="button"
                      onClick={() => setReviewPage((p) => p - 1)}
                      className="px-4 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark text-xs font-semibold hover:border-kridha-primary"
                    >
                      {hi ? "← पिछला" : "← Previous"}
                    </button>
                  )}
                  {reviewData?.meta?.hasMore && (
                    <button
                      type="button"
                      onClick={() => setReviewPage((p) => p + 1)}
                      className="px-4 py-2 rounded-lg border border-border-DEFAULT dark:border-border-dark text-xs font-semibold hover:border-kridha-primary"
                    >
                      {hi ? "अगला →" : "Next →"}
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
