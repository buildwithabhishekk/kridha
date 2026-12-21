"use client";

/**
 * Advance Payment Page (`/pay`).
 *
 * - Zero `useEffect`: preloads Razorpay `checkout.js` declaratively via Next.js `<Script>`
 *   and awaits script readiness on demand inside the `openRazorpay` click handler.
 * - Detects `razorpayOrderId === "mock_order"` (`LOAD_TEST_MODE=true` in `.env`) and
 *   surfaces a clear actionable diagnostic instead of opening a broken Razorpay modal.
 * - Verifies Checkout signatures server-side via `POST /api/payments/verify`.
 */

import { useState, Suspense } from "react";
import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { useRouter, useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Lock,
  Shield,
  Package,
} from "lucide-react";
import { useLangStore } from "@/stores/langStore";
import { Button } from "@/components/ui/Button";
import { api } from "@/lib/api";

interface RzOptions {
  key: string;
  order_id: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  image: string;
  prefill?: { name?: string; contact?: string };
  theme?: { color?: string };
  handler(response: {
    razorpay_payment_id: string;
    razorpay_order_id: string;
    razorpay_signature: string;
  }): void;
  modal: { ondismiss(): void; escape: boolean };
}

interface RzPaymentFailedResponse {
  error?: {
    description?: string;
    code?: string;
    reason?: string;
  };
}

interface RzInstance {
  open(): void;
  on(
    event: "payment.failed",
    handler: (response: RzPaymentFailedResponse) => void,
  ): void;
}

declare global {
  interface Window {
    Razorpay?: new (options: RzOptions) => RzInstance;
  }
}

const RAZORPAY_SCRIPT_SRC = "https://checkout.razorpay.com/v1/checkout.js";

/**
 * Event-driven Razorpay script loader (no `useEffect` needed).
 * Resolves immediately if `<Script>` already loaded `window.Razorpay`; otherwise
 * awaits the existing or freshly appended `<script>` tag with a 10s timeout.
 */
function ensureRazorpayLoaded(): Promise<void> {
  if (typeof window === "undefined") {
    return Promise.reject(new Error("Window unavailable"));
  }
  if (window.Razorpay) {
    return Promise.resolve();
  }

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src*="checkout.razorpay.com/v1/checkout.js"]',
    );
    const script = existing ?? document.createElement("script");

    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error("Razorpay checkout script timed out"));
    }, 10_000);

    const onLoad = () => {
      cleanup();
      if (window.Razorpay) {
        resolve();
      } else {
        reject(new Error("Razorpay failed to initialize"));
      }
    };

    const onError = () => {
      cleanup();
      reject(new Error("Failed to load Razorpay script"));
    };

    const cleanup = () => {
      window.clearTimeout(timeout);
      script.removeEventListener("load", onLoad);
      script.removeEventListener("error", onError);
    };

    script.addEventListener("load", onLoad);
    script.addEventListener("error", onError);

    if (!existing) {
      script.src = RAZORPAY_SCRIPT_SRC;
      script.async = true;
      document.body.appendChild(script);
    }
  });
}

function PayContent() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const qc = useQueryClient();
  const params = useSearchParams();

  const orderId = params.get("orderId") ?? "";
  const advance = Number(params.get("advance") ?? "0");
  const razorpayOrderId = params.get("razorpayOrderId") ?? "";
  const isMockOrder = razorpayOrderId === "mock_order";

  const [status, setStatus] = useState<
    "idle" | "loading" | "success" | "error"
  >("idle");
  const [errMsg, setErrMsg] = useState("");
  const [paymentId, setPaymentId] = useState("");

  async function openRazorpay() {
    if (isMockOrder) {
      setErrMsg(
        'LOAD_TEST_MODE="true" is enabled in .env, so Razorpay was bypassed with "mock_order". Remove LOAD_TEST_MODE from .env and restart `npm run dev` to test real Razorpay Test Mode.',
      );
      return;
    }

    const rzpKey = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
    if (!rzpKey) {
      setErrMsg(
        "Razorpay key missing — set NEXT_PUBLIC_RAZORPAY_KEY_ID in .env",
      );
      return;
    }

    setStatus("loading");
    setErrMsg("");

    try {
      await ensureRazorpayLoaded();
    } catch {
      setStatus("error");
      setErrMsg(
        hi
          ? "Razorpay भुगतान स्क्रिप्ट लोड नहीं हो सकी। इंटरनेट या ऐड-ब्लॉकर जाँचें और पुनः प्रयास करें।"
          : "Could not load Razorpay checkout script. Check your network or ad-blocker and retry.",
      );
      return;
    }

    if (!window.Razorpay || !razorpayOrderId) {
      setStatus("error");
      setErrMsg(
        hi
          ? "भुगतान गेटवे अभी तैयार नहीं है — कृपया पुनः प्रयास करें।"
          : "Payment gateway is not ready yet — please retry.",
      );
      return;
    }

    try {
      const rzp = new window.Razorpay({
        key: rzpKey,
        order_id: razorpayOrderId,
        amount: Math.round(advance * 100),
        currency: "INR",
        name: "Kridha",
        description: hi
          ? `ऑर्डर एडवांस #${orderId.slice(-6)}`
          : `Order advance #${orderId.slice(-6)}`,
        image: "/images/kridha_logo_nav.png",
        theme: { color: "#2A9D8F" },
        handler: async (response) => {
          setPaymentId(response.razorpay_payment_id);
          setStatus("loading");
          try {
            await api.post("/payments/verify", {
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
            });
            await qc.invalidateQueries({ queryKey: ["orders"] });
            setStatus("success");
            setTimeout(() => router.push("/profile/orders"), 1500);
          } catch {
            setStatus("error");
            setErrMsg(
              hi
                ? "भुगतान सत्यापन में देरी हुई — कृपया 'मेरे ऑर्डर' पेज पर स्थिति जांचें।"
                : "Payment verification delayed — please check your My Orders page.",
            );
          }
        },
        modal: {
          ondismiss: () => setStatus("idle"),
          escape: true,
        },
      });

      rzp.on("payment.failed", (res) => {
        setStatus("error");
        setErrMsg(
          res.error?.description ||
            (hi
              ? "भुगतान विफल रहा — पुनः प्रयास करें।"
              : "Payment failed — please retry."),
        );
      });

      rzp.open();
    } catch {
      setStatus("error");
      setErrMsg(
        hi ? "भुगतान विंडो नहीं खुल सकी।" : "Could not open Razorpay checkout.",
      );
    }
  }

  if (!orderId || !razorpayOrderId || !advance) {
    return (
      <div className="flex flex-col items-center py-20 gap-4 text-center px-4">
        <AlertCircle className="w-12 h-12 text-error" />
        <p className="text-h5 font-bold text-[var(--color-text)]">
          {hi ? "गलत पेमेंट लिंक" : "Invalid payment link"}
        </p>
        <Button variant="outline" asChild>
          <Link href="/profile/orders">
            {hi ? "मेरे ऑर्डर पर जाएं" : "Go to My Orders"}
          </Link>
        </Button>
      </div>
    );
  }

  return (
    <>
      {!isMockOrder && (
        <Script src={RAZORPAY_SCRIPT_SRC} strategy="afterInteractive" />
      )}
      <div className="py-12 px-4 flex items-center justify-center">
        <div className="w-full max-w-md">
          <div className="bg-[var(--color-surface)] dark:bg-surface-dark rounded-2xl border border-border-DEFAULT dark:border-border-dark shadow-lg overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-kridha-primary to-kridha-primary-hover px-6 py-5 text-center">
              <Image
                src="/images/kridha_logo_nav.png"
                alt="Kridha"
                width={36}
                height={36}
                className="mx-auto mb-2"
              />
              <p className="text-white font-bold text-label-lg">Kridha</p>
              <p className="text-white/85 text-label-xs mt-0.5">
                {hi
                  ? "सुरक्षित एडवांस पेमेंट"
                  : "Secure Booking Advance Payment"}
              </p>
            </div>

            <div className="px-6 py-6 space-y-5">
              {status === "success" ? (
                <div className="text-center space-y-3 py-2">
                  <div className="w-16 h-16 rounded-full bg-green-100 dark:bg-green-950/40 flex items-center justify-center mx-auto">
                    <CheckCircle2 className="w-8 h-8 text-green-600 dark:text-green-400" />
                  </div>
                  <p className="text-h5 font-bold text-[var(--color-text)]">
                    {hi ? "पेमेंट सफल रहा!" : "Payment Successful!"}
                  </p>
                  <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark">
                    {hi
                      ? "आपका ऑर्डर कन्फर्म हो गया है..."
                      : "Your order has been confirmed..."}
                  </p>
                  {paymentId && (
                    <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark font-mono bg-gray-50 dark:bg-gray-800 px-3 py-1.5 rounded-lg">
                      ID: {paymentId.slice(-12)}
                    </p>
                  )}
                  <div className="flex items-center justify-center gap-2 text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    {hi
                      ? "मेरे ऑर्डर पर जा रहे हैं..."
                      : "Redirecting to My Orders..."}
                  </div>
                </div>
              ) : (
                <>
                  {/* Amount */}
                  <div className="text-center bg-kridha-secondary dark:bg-kridha-primary/10 rounded-2xl py-5 px-4">
                    <p className="text-label-sm text-muted-DEFAULT dark:text-muted-dark mb-1">
                      {hi ? "बुकिंग एडवांस राशि" : "Advance Amount Due Now"}
                    </p>
                    <p className="text-display-sm font-bold text-kridha-primary">
                      ₹{advance.toLocaleString("en-IN")}
                    </p>
                    <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
                      {hi ? "ऑर्डर ID:" : "Order ID:"} #
                      {orderId.slice(-8).toUpperCase()}
                    </p>
                  </div>

                  {/* Dev warning when LOAD_TEST_MODE=true bypassed Razorpay */}
                  {isMockOrder && (
                    <div className="flex items-start gap-2.5 px-4 py-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs leading-relaxed">
                      <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold mb-1">
                          LOAD_TEST_MODE is enabled in .env
                        </p>
                        <p>
                          Checkout returned{" "}
                          <code className="font-mono font-semibold">
                            mock_order
                          </code>{" "}
                          without calling Razorpay. Remove{" "}
                          <code className="font-mono font-semibold">
                            LOAD_TEST_MODE=&quot;true&quot;
                          </code>{" "}
                          from <code className="font-mono">.env</code> and
                          restart <code className="font-mono">npm run dev</code>{" "}
                          to open Razorpay Test Mode.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Info */}
                  <div className="space-y-2">
                    {[
                      {
                        icon: "⏱️",
                        en: "Stock is reserved for 15 minutes while you complete advance payment.",
                        hi: "एडवांस पेमेंट पूरा करने के लिए आपका स्टॉक 15 मिनट तक सुरक्षित है।",
                      },
                      {
                        icon: "🏪",
                        en: "Inspect goods at the store before paying the remaining balance.",
                        hi: "दुकान पर सामान जाँचने के बाद ही बाकी राशि चुकाएं।",
                      },
                      {
                        icon: "🔒",
                        en: "Server-verified payment powered by Razorpay.",
                        hi: "Razorpay से सुरक्षित और वेरिफाइड पेमेंट।",
                      },
                    ].map((item, i) => (
                      <div
                        key={i}
                        className="flex items-start gap-2.5 px-3 py-2 rounded-xl bg-gray-50 dark:bg-gray-800/50"
                      >
                        <span className="text-[15px] flex-shrink-0 mt-0.5">
                          {item.icon}
                        </span>
                        <p className="text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                          {hi ? item.hi : item.en}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Error */}
                  {(errMsg || status === "error") && (
                    <div className="flex items-start gap-2 px-4 py-3 rounded-xl bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800">
                      <AlertCircle className="w-4 h-4 text-error flex-shrink-0 mt-0.5" />
                      <p className="text-label-xs text-error">
                        {errMsg ||
                          (hi
                            ? "भुगतान विफल रहा — कृपया पुनः प्रयास करें।"
                            : "Payment failed — please try again.")}
                      </p>
                    </div>
                  )}

                  {/* Actions */}
                  <div className="space-y-2.5">
                    <Button
                      variant="primary"
                      size="lg"
                      className="w-full"
                      loading={status === "loading"}
                      onClick={() => void openRazorpay()}
                      disabled={status === "loading" || isMockOrder}
                    >
                      {status === "error"
                        ? hi
                          ? "फिर से कोशिश करें"
                          : "Retry Payment"
                        : hi
                          ? `₹${advance.toLocaleString("en-IN")} एडवांस पेमेंट करें`
                          : `Pay ₹${advance.toLocaleString("en-IN")} Advance`}
                    </Button>

                    <Button
                      variant="outline"
                      size="md"
                      className="w-full"
                      asChild
                    >
                      <Link
                        href="/profile/orders"
                        className="inline-flex items-center justify-center gap-2"
                      >
                        <Package className="w-4 h-4" />
                        {hi
                          ? "मेरे ऑर्डर देखें (बाद में पेमेंट / कैंसिल करें)"
                          : "View My Orders (Pay Later / Cancel)"}
                      </Link>
                    </Button>
                  </div>

                  {/* Security footer */}
                  <div className="flex items-center justify-center gap-3 pt-1">
                    <div className="flex items-center gap-1 text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                      <Lock className="w-3 h-3" />
                      SSL Secured
                    </div>
                    <span className="text-gray-300 dark:text-gray-700">·</span>
                    <div className="flex items-center gap-1 text-label-xs text-muted-DEFAULT dark:text-muted-dark">
                      <Shield className="w-3 h-3" />
                      Razorpay
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

export default function PayPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center min-h-[60vh]">
          <div className="w-8 h-8 border-4 border-kridha-primary border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <PayContent />
    </Suspense>
  );
}
