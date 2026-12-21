"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  CreditCard,
  Clock,
  CheckCircle2,
  IndianRupee,
  AlertCircle,
  ExternalLink,
  RefreshCw,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLangStore } from "@/stores/langStore";

interface PayoutItem {
  id: string;
  subOrderId: string;
  amount: number;
  status: "PENDING" | "PROCESSING" | "PAID" | "FAILED";
  processedAt: string | null;
  createdAt: string;
  subOrder?: {
    id: string;
    shortId: string;
    totalAmount: number;
    platformFee: number;
    advanceAmount: number;
    status: string;
    createdAt: string;
  };
}

interface PayoutsResponse {
  payouts: PayoutItem[];
  summary: {
    totalEarned: number;
    pendingAmount: number;
    processingAmount: number;
    paidAmount: number;
    count: number;
  };
  bank: {
    bankVerified: boolean;
    bankName: string | null;
    profileStatus: string;
  };
}

function statusPill(status: PayoutItem["status"], hi: boolean) {
  const styles: Record<PayoutItem["status"], string> = {
    PAID: "bg-emerald-100 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800",
    PROCESSING:
      "bg-blue-100 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200 dark:border-blue-800",
    PENDING:
      "bg-amber-100 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800",
    FAILED:
      "bg-red-100 dark:bg-red-950/50 text-red-700 dark:text-red-300 border-red-200 dark:border-red-800",
  };
  const labels: Record<PayoutItem["status"], { en: string; hi: string }> = {
    PAID: { en: "Paid", hi: "पेमेंट पूरा" },
    PROCESSING: { en: "Processing", hi: "प्रोसेस में" },
    PENDING: { en: "Pending", hi: "पेंडिंग" },
    FAILED: { en: "Failed", hi: "विफल" },
  };
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${styles[status]}`}
    >
      {hi ? labels[status].hi : labels[status].en}
    </span>
  );
}

export default function SellerPayoutsPage() {
  const { lang } = useLangStore();
  const hi = lang === "hi";

  const { data, isLoading, isFetching, refetch } = useQuery<PayoutsResponse>({
    queryKey: ["seller-payouts"],
    queryFn: () => api.get("/sellers/payouts").then((r) => r.data.data),
    staleTime: 30_000,
  });

  const payouts = data?.payouts ?? [];
  const summary = data?.summary;
  const bank = data?.bank;

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
            {hi ? "पेमेंट और कमाई" : "Payouts & Earnings Ledger"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark mt-0.5">
            {hi
              ? "OTP सत्यापन के बाद हर पूर्ण ऑर्डर का शुद्ध पेमेंट (प्लेटफॉर्म चार्ज घटाकर) यहाँ जुड़ता है।"
              : "Net seller earnings (order total minus 2% platform fee) queued automatically upon OTP handoff."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-xs font-semibold text-[var(--color-text)] hover:border-kridha-primary disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`}
          />
          {hi ? "रिफ्रेश" : "Refresh"}
        </button>
      </div>

      {/* Bank verification status */}
      {bank && !bank.bankVerified && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
          <AlertCircle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              {hi ? "बैंक वेरिफिकेशन पेंडिंग है" : "Bank Verification Pending"}
            </p>
            <p className="text-xs mt-0.5 opacity-90">
              {hi
                ? "एडमिन द्वारा बैंक विवरण वेरिफाइड होने के बाद पेंडिंग पेमेंट आपके खाते में भेजे जाएंगे।"
                : "Queued payouts will move to processing once an admin verifies your bank details."}
            </p>
          </div>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-DEFAULT dark:text-muted-dark">
              {hi ? "कुल शुद्ध कमाई" : "Total Net Earnings"}
            </span>
            <IndianRupee className="w-4 h-4 text-kridha-primary" />
          </div>
          <p className="text-2xl font-bold text-[var(--color-text)]">
            ₹{(summary?.totalEarned ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
            {summary?.count ?? 0} {hi ? "पेमेंट रिकॉर्ड" : "payout records"}
          </p>
        </div>

        <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-DEFAULT dark:text-muted-dark">
              {hi ? "पेंडिंग / प्रोसेस में" : "Pending & Processing"}
            </span>
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400" />
          </div>
          <p className="text-2xl font-bold text-amber-600 dark:text-amber-400">
            ₹
            {(
              (summary?.pendingAmount ?? 0) + (summary?.processingAmount ?? 0)
            ).toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
            {hi ? "रोज़ाना ऑटो-सेटल होता है" : "Processed by daily settlement cron"}
          </p>
        </div>

        <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-muted-DEFAULT dark:text-muted-dark">
              {hi ? "मिल चुका पेमेंट" : "Settled (Paid)"}
            </span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-emerald-600 dark:text-emerald-400">
            ₹{(summary?.paidAmount ?? 0).toLocaleString("en-IN")}
          </p>
          <p className="text-[11px] text-muted-DEFAULT dark:text-muted-dark mt-1">
            {bank?.bankName ?? (hi ? "लिंक किया गया बैंक खाता" : "Linked bank account")}
          </p>
        </div>
      </div>

      {/* Payout Ledger Table */}
      <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border-DEFAULT dark:border-border-dark flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-kridha-primary" />
          <h2 className="text-sm font-bold text-[var(--color-text)]">
            {hi ? "पेमेंट का इतिहास" : "Payout History"}
          </h2>
        </div>

        {isLoading ? (
          <div className="p-5 space-y-3">
            {[...Array(4)].map((_, i) => (
              <div
                key={i}
                className="h-12 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse"
              />
            ))}
          </div>
        ) : payouts.length === 0 ? (
          <div className="py-14 px-4 text-center space-y-2">
            <CreditCard className="w-10 h-10 text-muted-DEFAULT/50 mx-auto" />
            <p className="text-sm font-semibold text-[var(--color-text)]">
              {hi ? "अभी कोई पेमेंट रिकॉर्ड नहीं है" : "No payouts yet"}
            </p>
            <p className="text-xs text-muted-DEFAULT dark:text-muted-dark max-w-sm mx-auto">
              {hi
                ? "जब कोई ऑर्डर OTP सत्यापन के साथ पूरा होगा, तो उसका पेमेंट स्वतः यहाँ दिखाई देगा।"
                : "Completed pickup orders automatically create a payout entry here once the buyer OTP is verified."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-background-DEFAULT dark:bg-gray-900/50 border-b border-border-DEFAULT dark:border-border-dark">
                <tr>
                  {[
                    hi ? "ऑर्डर" : "Order",
                    hi ? "दिनांक" : "Date",
                    hi ? "ऑर्डर राशि" : "Gross",
                    hi ? "चार्ज" : "Fee",
                    hi ? "शुद्ध पेमेंट" : "Net Payout",
                    hi ? "स्थिति" : "Status",
                  ].map((h) => (
                    <th
                      key={h}
                      className="px-4 py-3 text-left text-xs font-semibold text-muted-DEFAULT dark:text-muted-dark whitespace-nowrap"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border-DEFAULT dark:divide-border-dark">
                {payouts.map((p) => (
                  <tr
                    key={p.id}
                    className="hover:bg-background-DEFAULT/60 dark:hover:bg-gray-800/30 transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono text-xs font-semibold">
                      <Link
                        href={`/seller/orders/${p.subOrderId}`}
                        className="inline-flex items-center gap-1 text-kridha-primary hover:underline"
                      >
                        {p.subOrder?.shortId ?? p.subOrderId.slice(-8)}
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted-DEFAULT dark:text-muted-dark whitespace-nowrap">
                      {new Date(p.createdAt).toLocaleDateString(
                        hi ? "hi-IN" : "en-IN",
                        { day: "numeric", month: "short", year: "numeric" },
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-[var(--color-text)]">
                      {p.subOrder
                        ? `₹${p.subOrder.totalAmount.toLocaleString("en-IN")}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-xs text-muted-DEFAULT dark:text-muted-dark">
                      {p.subOrder
                        ? `-₹${p.subOrder.platformFee.toLocaleString("en-IN")}`
                        : "—"}
                    </td>
                    <td className="px-4 py-3.5 text-sm font-bold text-kridha-primary">
                      ₹{p.amount.toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-3.5">{statusPill(p.status, hi)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
