"use client";

import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/hooks/useAuth";
import { useLangStore } from "@/stores/langStore";

export function RoleToggle() {
  const { isSeller, loading } = useAuth();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const pathname = usePathname();

  if (loading) return null;

  const isSellerView = pathname.startsWith("/seller");

  return (
    <div className="flex items-center bg-kridha-secondary dark:bg-surface-dark rounded-pill p-1 border border-border-DEFAULT dark:border-border-dark min-h-touch">
      <button
        type="button"
        onClick={() => router.push("/profile/dashboard")}
        className={`px-3 py-1.5 rounded-pill text-label-sm transition-all duration-200 ${
          !isSellerView
            ? "bg-white dark:bg-kridha-primary/20 text-kridha-primary font-semibold shadow-sm"
            : "text-muted opacity-60"
        }`}
      >
        {hi ? "खरीदार" : "Buyer"}
      </button>

      {isSeller && (
        <button
          type="button"
          onClick={() => router.push("/seller/dashboard")}
          className={`px-3 py-1.5 rounded-pill text-label-sm transition-all duration-200 ${
            isSellerView
              ? "bg-white dark:bg-kridha-primary/20 text-kridha-primary font-semibold shadow-sm"
              : "text-muted opacity-60"
          }`}
        >
          {hi ? "विक्रेता" : "Seller"}
        </button>
      )}
    </div>
  );
}
