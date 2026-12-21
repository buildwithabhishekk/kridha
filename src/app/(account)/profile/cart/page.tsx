"use client";

/**
 * Buyer Shopping Cart (`/profile/cart`).
 *
 * - Groups items by seller with live ₹1,000 per-seller minimum-order enforcement (`PlatformConfig`).
 * - Steps quantities strictly by `product.unitIncrement` with toast feedback on errors/actions.
 * - Shows accurate 2% clamped platform fee + per-seller advance breakdown in Hindi & English.
 */

import { useState, useMemo } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Trash2,
  Heart,
  BookmarkPlus,
  Plus,
  Minus,
  ShoppingCart,
  MapPin,
  Clock,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { Button } from "@/components/ui/Button";
import {
  calcAdvance as calcSellerAdvance,
  calcPlatformFee,
  roundMoney,
} from "@/lib/pricing";
import { resolveProductImages } from "@/lib/productImages";
import toast from "@/lib/toastNotifications";
import type { CartItem } from "@/types/dashboard";

const MIN_ORDER_PER_SELLER = 1000;

const UNIT_HI: Record<string, string> = {
  KG: "किलो",
  GRAM: "ग्राम",
  LITRE: "लीटर",
  ML: "मिली",
  PIECE: "पीस",
  DOZEN: "दर्जन",
  QUINTAL: "क्विंटल",
  TON: "टन",
  BUNDLE: "बंडल",
};

interface CartData {
  id: string;
  expiresAt: string;
  items: CartItem[];
  summary: { totalItems: number; totalAmount: number; sellerCount: number };
}

function DeleteItemModal({
  open,
  onClose,
  productName,
  onConfirm,
  loading,
}: {
  open: boolean;
  onClose: () => void;
  productName: string;
  onConfirm: () => void;
  loading: boolean;
}) {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  return (
    <Dialog.Root open={open} onOpenChange={(o) => !o && !loading && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 bg-black/50 z-overlay" />
        <Dialog.Content className="fixed bottom-0 sm:bottom-auto sm:top-1/2 sm:left-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 w-full sm:max-w-sm bg-[var(--color-surface)] dark:bg-surface-dark rounded-t-2xl sm:rounded-modal shadow-modal z-modal p-6">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-950/40 flex items-center justify-center flex-shrink-0">
              <Trash2 className="w-5 h-5 text-error" />
            </div>
            <div className="min-w-0">
              <Dialog.Title className="font-bold text-label-md text-[var(--color-text)]">
                {hi ? "कार्ट से हटाएं?" : "Remove from cart?"}
              </Dialog.Title>
              <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark truncate">
                {productName}
              </p>
            </div>
          </div>
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="flex-1"
              onClick={onClose}
              disabled={loading}
            >
              {hi ? "रहने दें" : "Keep it"}
            </Button>
            <Button
              type="button"
              variant="danger"
              size="lg"
              className="flex-1"
              onClick={onConfirm}
              loading={loading}
            >
              {hi ? "हटाएं" : "Remove"}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CartSkeleton() {
  return (
    <div className="space-y-4">
      {[...Array(2)].map((_, i) => (
        <div
          key={i}
          className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl overflow-hidden"
        >
          <div className="h-12 bg-gray-100 dark:bg-gray-800 animate-pulse" />
          <div className="p-5 space-y-4">
            {[...Array(2)].map((_, j) => (
              <div key={j} className="flex gap-4">
                <div className="w-20 h-20 bg-gray-200 dark:bg-gray-700 rounded-xl animate-pulse flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 bg-gray-200 dark:bg-gray-700 rounded w-3/4 animate-pulse" />
                  <div className="h-3 bg-gray-200 dark:bg-gray-700 rounded w-1/2 animate-pulse" />
                  <div className="h-8 bg-gray-200 dark:bg-gray-700 rounded w-32 animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function CartPage() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const qc = useQueryClient();
  const [deletingItem, setDeletingItem] = useState<CartItem | null>(null);

  const { data: cart, isLoading } = useQuery<CartData>({
    queryKey: ["cart"],
    queryFn: () => api.get("/cart").then((r) => r.data.data.cart),
    staleTime: 30_000,
    gcTime: 5 * 60 * 1000,
    retry: 2,
  });

  const updateQty = useMutation({
    mutationFn: ({ id, quantity }: { id: string; quantity: number }) =>
      api.patch(`/cart/${id}`, { quantity }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["cart"] }),
    onError: (err) => {
      const e = err as {
        response?: { data?: { code?: string; message?: string } };
      };
      const code = e.response?.data?.code;
      if (code === "INSUFFICIENT_STOCK") {
        toast.error(
          hi ? "इतना स्टॉक उपलब्ध नहीं है।" : "Not enough stock available.",
        );
      } else {
        toast.error(
          e.response?.data?.message ??
            (hi ? "मात्रा अपडेट नहीं हो सकी।" : "Could not update quantity."),
        );
      }
    },
  });

  const removeItem = useMutation({
    mutationFn: (id: string) => api.delete(`/cart/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
      setDeletingItem(null);
      toast.info(hi ? "कार्ट से हटाया गया" : "Removed from cart");
    },
    onError: () => {
      toast.error(
        hi ? "आइटम हटाने में त्रुटि हुई।" : "Failed to remove item.",
      );
    },
  });

  const saveForLater = useMutation({
    mutationFn: ({
      itemId,
      productId,
    }: {
      itemId: string;
      productId: string;
    }) =>
      Promise.all([
        api.delete(`/cart/${itemId}`),
        api.post("/saved", { productId, type: "SAVED_FOR_LATER" }),
      ]),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["cart"] });
      toast.success(hi ? "बाद के लिए सहेजा गया" : "Saved for later");
    },
    onError: (err) => {
      const e = err as { response?: { data?: { code?: string } } };
      if (e.response?.data?.code === "ALREADY_SAVED") {
        toast.info(hi ? "पहले से सहेजा गया है" : "Already saved for later");
      } else {
        toast.error(hi ? "सहेजने में त्रुटि हुई।" : "Could not save item.");
      }
    },
  });

  const addToFavorites = useMutation({
    mutationFn: (productId: string) =>
      api.post("/saved", { productId, type: "FAVOURITE" }),
    onSuccess: () => {
      toast.success(hi ? "पसंदीदा में जोड़ा गया" : "Added to favourites");
    },
    onError: (err) => {
      const e = err as { response?: { data?: { code?: string } } };
      if (e.response?.data?.code === "ALREADY_SAVED") {
        toast.info(hi ? "पहले से पसंदीदा में है" : "Already in favourites");
      } else {
        toast.error(
          hi ? "पसंदीदा में जोड़ने में त्रुटि हुई।" : "Could not add to favourites.",
        );
      }
    },
  });

  const groups = useMemo(() => {
    if (!cart?.items.length) return [];
    const map = new Map<
      string,
      { sellerName: string; city: string; items: CartItem[] }
    >();
    for (const item of cart.items) {
      const key = item.product.seller.storeName;
      if (!map.has(key))
        map.set(key, {
          sellerName: item.product.seller.storeName,
          city: item.product.seller.city,
          items: [],
        });
      map.get(key)!.items.push(item);
    }
    return Array.from(map.values());
  }, [cart]);

  const totalAmount = roundMoney(
    cart?.items.reduce((s, i) => s + i.subTotal, 0) ?? 0,
  );
  const totalItems = cart?.items.length ?? 0;
  const advance = groups.reduce(
    (s, g) =>
      s + calcSellerAdvance(g.items.reduce((ss, i) => ss + i.subTotal, 0)),
    0,
  );
  const platformFee = groups.reduce(
    (s, g) =>
      s + calcPlatformFee(g.items.reduce((ss, i) => ss + i.subTotal, 0)),
    0,
  );
  const hasBelowMinSeller = groups.some(
    (g) =>
      roundMoney(g.items.reduce((s, i) => s + i.subTotal, 0)) <
      MIN_ORDER_PER_SELLER,
  );

  if (!isLoading && !cart?.items.length) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <div className="w-20 h-20 rounded-2xl bg-kridha-secondary dark:bg-kridha-primary/10 flex items-center justify-center mx-auto mb-5">
          <ShoppingCart className="w-10 h-10 text-kridha-primary" />
        </div>
        <h1 className="text-h4 font-bold text-[var(--color-text)] mb-2">
          {hi ? "आपकी कार्ट खाली है" : "Your cart is empty"}
        </h1>
        <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark mb-6">
          {hi
            ? "आसपास का थोक सामान देखें और अपनी कार्ट में जोड़ें"
            : "Browse nearby wholesale products and add them to your cart"}
        </p>
        <Button variant="primary" size="lg" asChild>
          <Link href="/products">{hi ? "सामान देखें" : "Browse Products"}</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6">
      <h1 className="text-h4 font-bold text-[var(--color-text)] mb-1">
        {hi ? "आपकी कार्ट" : "Your Cart"}
      </h1>
      {!isLoading && (
        <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark mb-6">
          {hi
            ? `${totalItems} सामान · ${groups.length} दुकानदार`
            : `${totalItems} ${totalItems === 1 ? "item" : "items"} · ${groups.length} ${groups.length === 1 ? "seller" : "sellers"}`}
        </p>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-[1fr_340px] gap-6 items-start">
        {/* ── Items ─────────────────────────────────────────────────────── */}
        <div className="space-y-4">
          {isLoading && <CartSkeleton />}
          {!isLoading &&
            groups.map((group) => {
              const sellerSubtotal = roundMoney(
                group.items.reduce((s, i) => s + i.subTotal, 0),
              );
              const shortfall = roundMoney(
                Math.max(0, MIN_ORDER_PER_SELLER - sellerSubtotal),
              );
              return (
                <div
                  key={group.sellerName}
                  className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl overflow-hidden"
                >
                  {/* Seller header */}
                  <div className="flex items-center gap-3 px-5 py-3.5 border-b border-border-DEFAULT dark:border-border-dark bg-gray-50/50 dark:bg-gray-800/20">
                    <div className="w-7 h-7 rounded-lg bg-kridha-secondary dark:bg-kridha-primary/10 flex items-center justify-center text-kridha-primary font-bold text-label-xs flex-shrink-0">
                      {group.sellerName.charAt(0)}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-semibold text-label-sm text-[var(--color-text)] truncate">
                        {group.sellerName}
                      </p>
                      <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark flex items-center gap-1">
                        <MapPin className="w-2.5 h-2.5" />
                        {group.city}
                      </p>
                    </div>
                    <p className="text-label-sm font-semibold text-kridha-primary flex-shrink-0">
                      ₹{sellerSubtotal.toLocaleString("en-IN")}
                    </p>
                  </div>

                  {/* Per-seller ₹1,000 minimum order notice */}
                  {shortfall > 0 ? (
                    <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/60 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 font-medium">
                      <AlertCircle className="w-4 h-4 flex-shrink-0" />
                      <span>
                        {hi
                          ? `कम से कम ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} ऑर्डर के लिए इस दुकान से ₹${shortfall.toLocaleString("en-IN")} का सामान और जोड़ें।`
                          : `Add ₹${shortfall.toLocaleString("en-IN")} more from this seller to meet the ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} minimum order.`}
                      </span>
                    </div>
                  ) : (
                    <div className="px-5 py-2 bg-emerald-50/70 dark:bg-emerald-950/20 border-b border-emerald-200/70 dark:border-emerald-900/50 flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                      <span>
                        {hi
                          ? `₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} कम से कम ऑर्डर पूरा हुआ`
                          : `₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} minimum order met`}
                      </span>
                    </div>
                  )}

                  {/* Items */}
                  <div className="divide-y divide-gray-100 dark:divide-gray-800">
                    {group.items.map((item) => {
                      const unitDisplay = hi
                        ? (UNIT_HI[item.product.unit] ??
                          item.product.unit.toLowerCase())
                        : item.product.unit.toLowerCase();
                      const prodTitle = hi
                        ? (item.product.nameHi ?? item.product.nameEn)
                        : item.product.nameEn;
                      return (
                        <div key={item.id} className="p-4 sm:p-5">
                          <div className="flex gap-4">
                            {/* Image */}
                            <div className="w-20 h-20 rounded-xl overflow-hidden border border-border-DEFAULT dark:border-border-dark bg-gray-100 dark:bg-gray-800 flex-shrink-0 relative">
                              {(() => {
                                const imgSrc = resolveProductImages(
                                  item.product.imageUrls,
                                  item.product.category,
                                  item.productId,
                                )[0];
                                return (
                                  <Image
                                    src={imgSrc}
                                    alt={prodTitle}
                                    fill
                                    unoptimized={imgSrc.endsWith(".svg")}
                                    className="object-cover"
                                  />
                                );
                              })()}
                            </div>

                            {/* Content */}
                            <div className="flex-1 min-w-0">
                              <Link
                                href={`/products/${item.productId}`}
                                className="font-semibold text-label-md text-[var(--color-text)] hover:text-kridha-primary transition-colors line-clamp-2 mb-0.5 block"
                              >
                                {prodTitle}
                              </Link>
                              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mb-2">
                                {hi
                                  ? `कम से कम ${item.product.minOrderQuantity} ${unitDisplay} · स्टेप +${item.product.unitIncrement}`
                                  : `Min ${item.product.minOrderQuantity} ${unitDisplay} · Step +${item.product.unitIncrement}`}
                              </p>

                              {/* Price */}
                              <div className="flex items-baseline gap-1.5 mb-3 flex-wrap">
                                <span className="text-label-md font-bold text-kridha-primary">
                                  ₹{item.unitPrice.toLocaleString("en-IN")}
                                </span>
                                <span className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                                  / {unitDisplay}
                                </span>
                                <span className="text-label-xs font-semibold text-[var(--color-text)] ml-2">
                                  = ₹{item.subTotal.toLocaleString("en-IN")}
                                </span>
                              </div>

                              {/* Qty stepper + actions */}
                              <div className="flex items-center gap-3 flex-wrap">
                                <div className="flex items-center gap-0">
                                  <button
                                    type="button"
                                    aria-label={
                                      hi ? "मात्रा घटाएं" : "Decrease quantity"
                                    }
                                    onClick={() => {
                                      const step =
                                        item.product.unitIncrement || 1;
                                      const min =
                                        item.product.minOrderQuantity || 1;
                                      updateQty.mutate({
                                        id: item.id,
                                        quantity: Math.max(
                                          min,
                                          item.quantity - step,
                                        ),
                                      });
                                    }}
                                    disabled={
                                      item.quantity <=
                                        (item.product.minOrderQuantity || 1) ||
                                      updateQty.isPending
                                    }
                                    className="w-9 h-9 flex items-center justify-center rounded-l-xl border border-border-DEFAULT dark:border-border-dark bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 transition-colors text-[var(--color-text)]"
                                  >
                                    <Minus className="w-3.5 h-3.5" />
                                  </button>
                                  <div className="min-w-[3.5rem] px-2 h-9 flex items-center justify-center border-t border-b border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-label-md font-bold text-[var(--color-text)]">
                                    {item.quantity}
                                  </div>
                                  <button
                                    type="button"
                                    aria-label={
                                      hi ? "मात्रा बढ़ाएं" : "Increase quantity"
                                    }
                                    onClick={() => {
                                      const step =
                                        item.product.unitIncrement || 1;
                                      updateQty.mutate({
                                        id: item.id,
                                        quantity: item.quantity + step,
                                      });
                                    }}
                                    disabled={updateQty.isPending}
                                    className="w-9 h-9 flex items-center justify-center rounded-r-xl border border-border-DEFAULT dark:border-border-dark bg-gray-50 dark:bg-gray-800 hover:bg-gray-100 dark:hover:bg-gray-700 disabled:opacity-40 transition-colors text-[var(--color-text)]"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                  </button>
                                </div>

                                <div className="flex items-center gap-1 flex-wrap">
                                  <button
                                    type="button"
                                    onClick={() => setDeletingItem(item)}
                                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-label-xs text-error hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors font-medium"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    {hi ? "हटाएं" : "Remove"}
                                  </button>
                                  <span className="text-gray-300 dark:text-gray-700">
                                    |
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      saveForLater.mutate({
                                        itemId: item.id,
                                        productId: item.productId,
                                      })
                                    }
                                    disabled={saveForLater.isPending}
                                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-label-xs text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary hover:bg-kridha-secondary dark:hover:bg-kridha-primary/10 transition-colors font-medium"
                                  >
                                    <BookmarkPlus className="w-3.5 h-3.5" />
                                    {hi ? "बाद के लिए" : "Save later"}
                                  </button>
                                  <span className="text-gray-300 dark:text-gray-700">
                                    |
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      addToFavorites.mutate(item.productId)
                                    }
                                    disabled={addToFavorites.isPending}
                                    className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-label-xs text-muted-DEFAULT dark:text-muted-dark hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 transition-colors font-medium"
                                  >
                                    <Heart className="w-3.5 h-3.5" />
                                    {hi ? "पसंदीदा" : "Favourite"}
                                  </button>
                                </div>
                              </div>
                            </div>
                          </div>

                          {/* Pickup info */}
                          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/50">
                            <Clock className="w-3.5 h-3.5 text-muted-DEFAULT dark:text-muted-dark flex-shrink-0" />
                            <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                              {hi ? "पिकअप:" : "Pickup:"}{" "}
                              {new Date(item.pickupDate).toLocaleDateString(
                                hi ? "hi-IN" : "en-IN",
                                {
                                  weekday: "short",
                                  day: "numeric",
                                  month: "short",
                                },
                              )}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
        </div>

        {/* ── Summary ─────────────────────────────────────────────────────── */}
        <div className="xl:sticky xl:top-24 space-y-3">
          <div className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl p-5">
            <h2 className="text-label-lg font-bold text-[var(--color-text)] mb-4">
              {hi ? "ऑर्डर सारांश" : "Order Summary"}
            </h2>
            {isLoading ? (
              <div className="space-y-3">
                {[...Array(4)].map((_, i) => (
                  <div
                    key={i}
                    className="h-4 bg-gray-200 dark:bg-gray-700 rounded animate-pulse"
                  />
                ))}
              </div>
            ) : (
              <>
                <div className="space-y-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
                  <div className="flex justify-between">
                    <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                      {hi ? `सामान (${totalItems})` : `Items (${totalItems})`}
                    </span>
                    <span className="text-label-sm font-medium text-[var(--color-text)]">
                      ₹{totalAmount.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark block">
                        {hi ? "प्लेटफॉर्म चार्ज (2%)" : "Platform fee (2%)"}
                      </span>
                      <span className="text-[11px] text-muted-DEFAULT dark:text-muted-dark">
                        {hi
                          ? "₹10–₹500/दुकान · कुल राशि में शामिल"
                          : "₹10–₹500/seller · included in total"}
                      </span>
                    </div>
                    <span className="text-label-sm font-medium text-[var(--color-text)] flex-shrink-0">
                      ₹{platformFee.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
                <div className="flex justify-between pt-4 mb-4">
                  <span className="font-bold text-label-md text-[var(--color-text)]">
                    {hi ? "कुल राशि" : "Total"}
                  </span>
                  <span className="font-bold text-label-lg text-kridha-primary">
                    ₹{totalAmount.toLocaleString("en-IN")}
                  </span>
                </div>
                {/* Advance callout */}
                <div className="flex items-start gap-2 px-3 py-2.5 rounded-xl bg-kridha-secondary dark:bg-kridha-primary/10 mb-4">
                  <AlertCircle className="w-4 h-4 text-kridha-primary flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-label-xs font-semibold text-kridha-primary">
                      {hi ? "अभी देय एडवांस" : "Advance due now"}: ₹
                      {advance.toLocaleString("en-IN")}
                    </p>
                    <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-0.5">
                      {hi
                        ? "बाकी राशि पिकअप पर सामान जाँचने के बाद दें"
                        : "Remaining balance paid at pickup after inspection"}
                    </p>
                  </div>
                </div>

                {hasBelowMinSeller && (
                  <p className="text-xs text-amber-700 dark:text-amber-400 font-medium mb-3">
                    {hi
                      ? `चेकआउट के लिए हर दुकान का ऑर्डर कम से कम ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} होना चाहिए।`
                      : `Each seller order must be at least ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} to checkout.`}
                  </p>
                )}

                <Button
                  variant="primary"
                  size="lg"
                  className="w-full"
                  onClick={() => router.push("/checkout")}
                  disabled={!cart?.items.length || hasBelowMinSeller}
                >
                  {hi ? "चेकआउट पर जाएं" : "Proceed to Checkout"}
                </Button>
                <Link
                  href="/products"
                  className="block mt-2.5 text-center text-label-xs text-kridha-primary hover:underline font-medium"
                >
                  {hi ? "खरीदारी जारी रखें" : "Continue shopping"}
                </Link>
              </>
            )}
          </div>

          {!isLoading && groups.length > 1 && (
            <div className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl p-5">
              <p className="text-label-sm font-semibold text-[var(--color-text)] mb-3">
                {groups.length} {hi ? "विक्रेता" : "Sellers"}
              </p>
              <div className="space-y-2">
                {groups.map((g) => (
                  <div
                    key={g.sellerName}
                    className="flex justify-between items-center"
                  >
                    <span className="text-label-xs text-[var(--color-text)] truncate max-w-36">
                      {g.sellerName}
                    </span>
                    <span className="text-label-xs font-semibold text-kridha-primary">
                      ₹
                      {g.items
                        .reduce((s, i) => s + i.subTotal, 0)
                        .toLocaleString("en-IN")}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {deletingItem && (
        <DeleteItemModal
          open={!!deletingItem}
          onClose={() => setDeletingItem(null)}
          productName={
            hi
              ? (deletingItem.product.nameHi ?? deletingItem.product.nameEn)
              : deletingItem.product.nameEn
          }
          onConfirm={() => removeItem.mutate(deletingItem.id)}
          loading={removeItem.isPending}
        />
      )}
    </div>
  );
}
