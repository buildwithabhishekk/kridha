"use client";

import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { Store } from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { useLangStore } from "@/stores/langStore";

interface RoleToggleProps {
  fullWidth?: boolean;
  onSelect?: () => void;
}

export function RoleToggle({ fullWidth = false, onSelect }: RoleToggleProps) {
  const { isSeller, loading } = useAuth();
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const router = useRouter();
  const pathname = usePathname();

  if (loading) return null;

  const isSellerView = pathname.startsWith("/seller");

  return (
    <div
      className={`${
        fullWidth ? "grid grid-cols-2 w-full" : "inline-flex items-center"
      } bg-kridha-secondary dark:bg-surface-dark rounded-pill p-1 border border-border-DEFAULT dark:border-border-dark gap-1`}
    >
      <button
        type="button"
        onClick={() => {
          onSelect?.();
          router.push("/profile/dashboard");
        }}
        className={`px-2.5 py-1.5 rounded-pill text-xs text-center whitespace-nowrap transition-all duration-200 ${
          !isSellerView
            ? "bg-white dark:bg-kridha-primary/20 text-kridha-primary font-semibold shadow-sm"
            : "text-muted opacity-70 hover:opacity-100"
        }`}
      >
        {hi ? "खरीदारी" : "Buying"}
      </button>

      {isSeller ? (
        <button
          type="button"
          onClick={() => {
            onSelect?.();
            router.push("/seller/dashboard");
          }}
          className={`px-2.5 py-1.5 rounded-pill text-xs text-center whitespace-nowrap transition-all duration-200 ${
            isSellerView
              ? "bg-white dark:bg-kridha-primary/20 text-kridha-primary font-semibold shadow-sm"
              : "text-muted opacity-70 hover:opacity-100"
          }`}
        >
          {hi ? "बिक्री" : "Selling"}
        </button>
      ) : (
        <Link
          href="/seller-registration"
          onClick={() => onSelect?.()}
          className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-pill text-xs font-semibold text-kridha-primary hover:bg-white/80 dark:hover:bg-kridha-primary/15 transition-colors whitespace-nowrap"
        >
          <Store className="w-3.5 h-3.5 flex-shrink-0" />
          <span>{hi ? "सामान बेचें" : "Start Selling"}</span>
        </Link>
      )}
    </div>
  );
}
