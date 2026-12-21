"use client";

/**
 * Multi-Seller Checkout Page (`/checkout`).
 *
 * - Displays per-seller subtotals, advance, remaining balance, and 2% clamped platform fee.
 * - Enforces ₹1,000 per-seller minimum order upfront before invoking `POST /api/cart/checkout`.
 * - Fully localized in Hindi & English.
 */

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowLeft,
  MapPin,
  Clock,
  Package,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";
import { Button } from "@/components/ui/Button";
import { calcAdvance, calcPlatformFee, roundMoney } from "@/lib/pricing";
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

export default function CheckoutPage() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const qc = useQueryClient();
  const [placing, setPlacing] = useState(false);
  const [err, setErr] = useState("");

  const { data: cart, isLoading } = useQuery<CartData>({
    queryKey: ["cart"],
    queryFn: () => api.get("/cart").then((r) => r.data.data.cart),
    staleTime: 30_000,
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
  const totalAdvance = groups.reduce(
    (s, g) => s + calcAdvance(g.items.reduce((ss, i) => ss + i.subTotal, 0)),
    0,
  );
  const totalPlatformFee = groups.reduce(
    (s, g) =>
      s + calcPlatformFee(g.items.reduce((ss, i) => ss + i.subTotal, 0)),
    0,
  );
  const hasBelowMinSeller = groups.some(
    (g) =>
      roundMoney(g.items.reduce((s, i) => s + i.subTotal, 0)) <
      MIN_ORDER_PER_SELLER,
  );

  async function placeOrder() {
    setPlacing(true);
    setErr("");
    try {
      const res = await api.post("/cart/checkout");
      const d = res.data.data;
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["cart"] }),
        qc.invalidateQueries({ queryKey: ["orders"] }),
        qc.invalidateQueries({ queryKey: ["orders-count"] }),
      ]);
      router.push(
        `/pay?orderId=${d.orderId}&advance=${d.advance.amount}&razorpayOrderId=${d.advance.razorpayOrderId}`,
      );
    } catch (e) {
      const ex = e as {
        response?: { data?: { message?: string; code?: string } };
      };
      const code = ex.response?.data?.code;
      setErr(
        code === "INSUFFICIENT_STOCK"
          ? hi
            ? "कुछ सामान अब स्टॉक में नहीं है — कृपया अपनी कार्ट अपडेट करें।"
            : "Some items are now out of stock — please update your cart."
          : code === "BELOW_MINIMUM_ORDER"
            ? hi
              ? `हर दुकान का ऑर्डर कम से कम ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} होना चाहिए।`
              : `Each seller order must be at least ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")}.`
            : (ex.response?.data?.message ??
              (hi ? "ऑर्डर करने में त्रुटि हुई।" : "Unable to place order.")),
      );
    } finally {
      setPlacing(false);
    }
  }

  if (isLoading)
    return (
      <div className="max-w-4xl mx-auto px-4 py-6 space-y-4">
        {[...Array(3)].map((_, i) => (
          <div
            key={i}
            className={`rounded-2xl bg-gray-200 dark:bg-gray-700 animate-pulse ${i === 0 ? "h-10" : "h-40"}`}
          />
        ))}
      </div>
    );

  if (!cart?.items.length)
    return (
      <div className="flex flex-col items-center py-24 gap-4 text-center px-4">
        <Package className="w-12 h-12 text-muted-DEFAULT dark:text-muted-dark" />
        <p className="text-h5 font-bold text-[var(--color-text)]">
          {hi ? "आपकी कार्ट खाली है" : "Cart is empty"}
        </p>
        <Button variant="primary" asChild>
          <Link href="/profile/cart">
            {hi ? "कार्ट देखें" : "View Cart"}
          </Link>
        </Button>
      </div>
    );

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6">
      <Link
        href="/profile/cart"
        className="inline-flex items-center gap-2 text-label-sm text-muted-DEFAULT dark:text-muted-dark hover:text-kridha-primary transition-colors mb-6"
      >
        <ArrowLeft className="w-4 h-4" />
        {hi ? "कार्ट पर वापस जाएं" : "Back to Cart"}
      </Link>
      <h1 className="text-h4 font-bold text-[var(--color-text)] mb-1">
        {hi ? "चेकआउट और पेमेंट" : "Checkout"}
      </h1>
      <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark mb-6">
        {hi
          ? "ऑर्डर बनने के बाद कार्ट स्वतः खाली हो जाएगी और 15 मिनट के लिए स्टॉक सुरक्षित होगा"
          : "Cart clears after order creation and reserves stock for 15 minutes"}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6 items-start">
        {/* ── Order groups ─────────────────────────────────────────────── */}
        <div className="space-y-4">
          {groups.map((group) => {
            const sellerTotal = roundMoney(
              group.items.reduce((s, i) => s + i.subTotal, 0),
            );
            const sellerAdvance = calcAdvance(sellerTotal);
            const sellerFee = calcPlatformFee(sellerTotal);
            const shortfall = roundMoney(
              Math.max(0, MIN_ORDER_PER_SELLER - sellerTotal),
            );
            return (
              <div
                key={group.sellerName}
                className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl overflow-hidden"
              >
                {/* Seller header */}
                <div className="flex items-center gap-3 px-5 py-3.5 border-b border-border-DEFAULT dark:border-border-dark bg-gray-50/50 dark:bg-gray-800/20">
                  <div className="w-8 h-8 rounded-xl bg-kridha-secondary dark:bg-kridha-primary/10 flex items-center justify-center text-kridha-primary font-bold text-label-sm flex-shrink-0">
                    {group.sellerName.charAt(0)}
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-label-md text-[var(--color-text)] truncate">
                      {group.sellerName}
                    </p>
                    <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark flex items-center gap-1">
                      <MapPin className="w-2.5 h-2.5" />
                      {group.city}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                      {group.items.length} {hi ? "सामान" : "items"}
                    </p>
                    <p className="font-bold text-label-md text-kridha-primary">
                      ₹{sellerTotal.toLocaleString("en-IN")}
                    </p>
                  </div>
                </div>

                {shortfall > 0 && (
                  <div className="px-5 py-2.5 bg-amber-50 dark:bg-amber-950/30 border-b border-amber-200 dark:border-amber-800/60 flex items-center gap-2 text-xs text-amber-800 dark:text-amber-300 font-medium">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>
                      {hi
                        ? `कम से कम ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} के लिए कार्ट में ₹${shortfall.toLocaleString("en-IN")} का सामान और जोड़ें।`
                        : `Below ₹${MIN_ORDER_PER_SELLER.toLocaleString("en-IN")} minimum — add ₹${shortfall.toLocaleString("en-IN")} more in Cart.`}
                    </span>
                  </div>
                )}

                {/* Items list */}
                <div className="px-5 py-4 space-y-3 border-b border-gray-100 dark:border-gray-800">
                  {group.items.map((item) => {
                    const unitDisplay = hi
                      ? (UNIT_HI[item.product.unit] ??
                        item.product.unit.toLowerCase())
                      : item.product.unit.toLowerCase();
                    return (
                      <div key={item.id} className="flex items-center gap-3">
                        <div className="w-2.5 h-2.5 rounded-full bg-kridha-primary/40 flex-shrink-0" />
                        <p className="flex-1 text-label-sm text-[var(--color-text)] truncate">
                          {hi
                            ? (item.product.nameHi ?? item.product.nameEn)
                            : item.product.nameEn}
                        </p>
                        <span className="text-label-xs text-muted-DEFAULT dark:text-muted-dark flex-shrink-0">
                          {item.quantity} {unitDisplay}
                        </span>
                        <span className="text-label-sm font-semibold text-[var(--color-text)] flex-shrink-0">
                          ₹{item.subTotal.toLocaleString("en-IN")}
                        </span>
                      </div>
                    );
                  })}
                </div>

                {/* Pickup info */}
                {group.items[0]?.pickupDate && (
                  <div className="px-5 py-3 flex items-center gap-2 border-b border-gray-100 dark:border-gray-800">
                    <Clock className="w-4 h-4 text-kridha-primary flex-shrink-0" />
                    <p className="text-label-sm text-[var(--color-text)]">
                      {hi ? "पिकअप तारीख:" : "Pickup:"}{" "}
                      {new Date(group.items[0].pickupDate).toLocaleDateString(
                        hi ? "hi-IN" : "en-IN",
                        { weekday: "long", day: "numeric", month: "long" },
                      )}
                    </p>
                  </div>
                )}

                {/* Per-seller breakdown */}
                <div className="px-5 py-3 bg-gray-50/50 dark:bg-gray-800/20">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                      {hi ? "कुल कीमत" : "Subtotal"}
                    </span>
                    <span className="font-semibold text-label-md text-[var(--color-text)]">
                      ₹{sellerTotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                      {hi ? "बुकिंग एडवांस (अभी)" : "Advance (now)"}
                    </span>
                    <span className="text-label-xs font-semibold text-kridha-primary">
                      ₹{sellerAdvance.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between items-center">
                    <span className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                      {hi
                        ? "बाकी पेमेंट (पिकअप पर)"
                        : "Remaining (at pickup)"}
                    </span>
                    <span className="text-label-xs font-semibold text-[var(--color-text)]">
                      ₹{(sellerTotal - sellerAdvance).toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex justify-between items-center mt-1 pt-1 border-t border-gray-200/70 dark:border-gray-700/60">
                    <span className="text-[11px] text-muted-DEFAULT dark:text-muted-dark">
                      {hi
                        ? "प्लेटफॉर्म चार्ज (2%, कुल में शामिल)"
                        : "Platform fee (2%, included)"}
                    </span>
                    <span className="text-[11px] font-medium text-muted-DEFAULT dark:text-muted-dark">
                      ₹{sellerFee.toLocaleString("en-IN")}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* ── Order summary sidebar ─────────────────────────────────────── */}
        <div className="lg:sticky lg:top-24 space-y-3">
          <div className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl p-5">
            <h2 className="text-label-lg font-bold text-[var(--color-text)] mb-4">
              {hi ? "पेमेंट की जानकारी" : "Payment Breakdown"}
            </h2>
            <div className="space-y-2.5 pb-4 border-b border-gray-100 dark:border-gray-800">
              <div className="flex justify-between">
                <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                  {hi ? "कुल ऑर्डर राशि" : "Order total"}
                </span>
                <span className="text-label-sm font-semibold text-[var(--color-text)]">
                  ₹{totalAmount.toLocaleString("en-IN")}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                  {hi ? "विक्रेता" : "Sellers"}
                </span>
                <span className="text-label-sm font-medium text-[var(--color-text)]">
                  {groups.length}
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
                  ₹{totalPlatformFee.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
            {/* Pay now */}
            <div className="py-4 border-b border-gray-100 dark:border-gray-800">
              <div className="flex justify-between items-center mb-1">
                <span className="font-bold text-label-md text-[var(--color-text)]">
                  {hi ? "अभी पेमेंट (एडवांस)" : "Pay now (advance)"}
                </span>
                <span className="font-bold text-h5 text-kridha-primary">
                  ₹{totalAdvance.toLocaleString("en-IN")}
                </span>
              </div>
              <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                {hi
                  ? "हर दुकान पर कम से कम ₹100 · ज़्यादा से ज़्यादा ₹500"
                  : "Min ₹100 · Max ₹500 per seller"}
              </p>
            </div>
            {/* Pay at pickup */}
            <div className="pt-4 pb-4 border-b border-gray-100 dark:border-gray-800">
              <div className="flex justify-between items-center">
                <span className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                  {hi ? "पिकअप पर देय राशि" : "Pay at pickup"}
                </span>
                <span className="font-semibold text-label-md text-[var(--color-text)]">
                  ₹{(totalAmount - totalAdvance).toLocaleString("en-IN")}
                </span>
              </div>
            </div>

            {err && (
              <div className="flex items-start gap-2 mt-4 mb-3 px-3 py-2.5 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800">
                <AlertCircle className="w-4 h-4 text-error flex-shrink-0 mt-0.5" />
                <p className="text-label-xs text-error">{err}</p>
              </div>
            )}

            <div className="space-y-2 mt-4">
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                loading={placing}
                disabled={placing || hasBelowMinSeller}
                onClick={placeOrder}
              >
                {hi
                  ? `₹${totalAdvance.toLocaleString("en-IN")} एडवांस पेमेंट करें`
                  : `Pay ₹${totalAdvance.toLocaleString("en-IN")} advance`}
              </Button>
              <p className="text-center text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                {hi ? "Razorpay द्वारा सुरक्षित" : "Secured by Razorpay"}
              </p>
            </div>
          </div>

          {/* Trust signals */}
          <div className="bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl p-4 space-y-2">
            {[
              {
                icon: "🔒",
                en: "Advance confirms your order & locks stock",
                hi: "एडवांस भुगतान से ऑर्डर व स्टॉक सुरक्षित होता है",
              },
              {
                icon: "🏪",
                en: "Balance paid at store after inspection",
                hi: "बाकी राशि दुकान पर सामान जाँचने के बाद दें",
              },
              {
                icon: "↩️",
                en: "Cancel before pickup for eligible refund",
                hi: "पिकअप से पहले रद्द करने पर नियमानुसार रिफंड",
              },
            ].map((item, i) => (
              <div key={i} className="flex items-start gap-2.5">
                <span className="text-[15px] flex-shrink-0 mt-0.5">
                  {item.icon}
                </span>
                <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                  {hi ? item.hi : item.en}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
