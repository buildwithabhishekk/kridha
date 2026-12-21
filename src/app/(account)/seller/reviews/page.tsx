"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Star, MessageSquare } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/hooks/useAuth";
import { useLangStore } from "@/stores/langStore";

interface SellerReviewRow {
  id: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  buyer?: { name: string };
  user?: { name: string } | null;
  product?: { nameEn: string; nameHi: string | null };
}

interface ReviewsPayload {
  reviews: SellerReviewRow[];
  averageRating: number;
  totalCount: number;
  meta?: { page: number; limit: number; total: number; hasMore: boolean };
}

export default function SellerReviewsPage() {
  const { user } = useAuth();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery<ReviewsPayload>({
    queryKey: ["seller-reviews", user?.id, page],
    queryFn: () =>
      api
        .get(`/reviews?sellerId=${user!.id}&page=${page}&limit=10`)
        .then((r) => r.data.data),
    enabled: Boolean(user?.id),
    staleTime: 60_000,
  });

  const reviews = data?.reviews ?? [];
  const avg = data?.averageRating ?? 0;
  const total = data?.totalCount ?? 0;

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {/* Header & Rating Summary */}
      <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
            {hi ? "ग्राहकों के रिव्यू और रेटिंग" : "Customer Reviews & Ratings"}
          </h1>
          <p className="text-xs sm:text-sm text-muted-DEFAULT dark:text-muted-dark mt-0.5">
            {hi
              ? "पूर्ण पिकअप ऑर्डर के बाद खरीदारों द्वारा दी गई वेरिफाइड रिव्यू"
              : "Verified buyer feedback submitted after completed store pickups."}
          </p>
        </div>

        <div className="flex items-center gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/70 px-4 py-3 rounded-xl flex-shrink-0">
          <Star className="w-7 h-7 fill-amber-400 text-amber-400" />
          <div>
            <p className="text-2xl font-bold text-[var(--color-text)] leading-none">
              {total > 0 ? avg.toFixed(1) : "—"}
            </p>
            <p className="text-xs text-muted-DEFAULT dark:text-muted-dark mt-1">
              {total}{" "}
              {hi ? "रिव्यू" : total === 1 ? "review" : "reviews"}
            </p>
          </div>
        </div>
      </div>

      {/* Reviews List */}
      {isLoading ? (
        <div className="space-y-3">
          {[...Array(4)].map((_, i) => (
            <div
              key={i}
              className="h-24 rounded-2xl bg-gray-100 dark:bg-gray-800 animate-pulse"
            />
          ))}
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark py-16 px-4 text-center space-y-2">
          <MessageSquare className="w-10 h-10 text-muted-DEFAULT/50 mx-auto" />
          <p className="text-sm font-semibold text-[var(--color-text)]">
            {hi ? "अभी कोई रिव्यू नहीं आया है" : "No customer reviews yet"}
          </p>
          <p className="text-xs text-muted-DEFAULT dark:text-muted-dark max-w-sm mx-auto">
            {hi
              ? "जैसे ही खरीदार आपके ऑर्डर का पिकअप पूरा करके रेटिंग देंगे, वे यहाँ दिखाई देंगी।"
              : "Reviews appear here once buyers complete pickup orders and rate your products."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {reviews.map((r) => {
            const reviewer =
              r.buyer?.name ??
              r.user?.name ??
              (hi ? "वेरिफाइड ग्राहक" : "Verified Buyer");
            const prodName = r.product
              ? hi
                ? (r.product.nameHi ?? r.product.nameEn)
                : r.product.nameEn
              : null;
            return (
              <article
                key={r.id}
                className="rounded-2xl bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark p-5 space-y-2"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-[var(--color-text)]">
                      {reviewer}
                    </p>
                    {prodName && (
                      <p className="text-xs text-kridha-primary font-medium">
                        {prodName}
                      </p>
                    )}
                  </div>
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
                      className={`w-4 h-4 ${
                        s <= r.rating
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
              </article>
            );
          })}

          {(page > 1 || data?.meta?.hasMore) && (
            <div className="flex justify-center gap-3 pt-2">
              {page > 1 && (
                <button
                  type="button"
                  onClick={() => setPage((p) => p - 1)}
                  className="px-4 py-2 rounded-xl border border-border-DEFAULT dark:border-border-dark text-xs font-semibold hover:border-kridha-primary"
                >
                  {hi ? "← पिछला" : "← Previous"}
                </button>
              )}
              {data?.meta?.hasMore && (
                <button
                  type="button"
                  onClick={() => setPage((p) => p + 1)}
                  className="px-4 py-2 rounded-xl border border-border-DEFAULT dark:border-border-dark text-xs font-semibold hover:border-kridha-primary"
                >
                  {hi ? "अगला →" : "Next →"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
