"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Pencil,
  Trash2,
  Plus,
  Search,
  PackageX,
  ShieldAlert,
  Clock,
} from "lucide-react";
import { AddProductModal } from "@/components/modals/AddProductModal";
import { EditProductModal } from "@/components/modals/EditProductModal";
import { DeleteProductModal } from "@/components/modals/DeleteProductModal";
import { useLangStore } from "@/stores/langStore";
import { api } from "@/lib/api";
import { resolveProductImages } from "@/lib/productImages";
import type { SellerProduct, SellerProfile } from "@/types/dashboard";
import { ProductWithRelations } from "@/repo/product.repo";
import { useTranslations } from "next-intl";

function SkeletonRow() {
  return (
    <div className="rounded-2xl bg-gray-100 dark:bg-gray-800 aspect-[3/4] animate-pulse" />
  );
}

export default function SellerProductsPage() {
  const { lang } = useLangStore();
  const hi = lang === "hi";
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingProduct, setEditingProduct] =
    useState<ProductWithRelations | null>(null);
  const [deletingProduct, setDeletingProduct] = useState<{
    id: string;
    nameEn: string;
  } | null>(null);
  const t = useTranslations("sellerProducts");

  const { data: sellerProfile } = useQuery<SellerProfile>({
    queryKey: ["seller-profile"],
    queryFn: async () => {
      const res = await api.get("/sellers/profile");
      return res.data.data;
    },
    staleTime: 60_000,
  });

  const { data: products = [], isLoading } = useQuery<SellerProduct[]>({
    queryKey: ["seller-products"],
    queryFn: async () => {
      const res = await api.get("/products/mine");
      return res.data.data;
    },
  });

  const profileStatus = sellerProfile?.profileStatus;
  const isVerified = profileStatus === "VERIFIED";
  const isUnverified = Boolean(profileStatus && profileStatus !== "VERIFIED");

  function StockBadge({ available }: { available: number }) {
    if (available === 0) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-red-100 dark:bg-red-900 text-red-600 dark:text-red-300">
          {t("stock_out")}
        </span>
      );
    }
    if (available <= 10) {
      return (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900 text-amber-700 dark:text-amber-300">
          {t("stock_low")}: {available}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-semibold bg-green-100 dark:bg-green-900 text-green-700 dark:text-green-300">
        {t("stock_available")}: {available}
      </span>
    );
  }

  function invalidate() {
    queryClient.invalidateQueries({ queryKey: ["seller-products"] });
  }

  const filtered = products.filter(
    (p) =>
      p.nameEn.toLowerCase().includes(search.toLowerCase()) ||
      (p.nameHi ?? "").includes(search),
  );

  return (
    <div className="px-2 py-4 sm:p-6 max-w-2xl md:max-w-5xl mx-auto w-full space-y-4">
      {/* Header & Add button */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-[var(--color-text)]">
            {t("title")}
          </h2>
          {!isLoading && (
            <p className="text-sm text-muted-DEFAULT dark:text-muted-dark">
              {products.length} {t("count")}
            </p>
          )}
        </div>
        <button
          type="button"
          disabled={isUnverified}
          onClick={() => setIsAddOpen(true)}
          title={
            isUnverified
              ? hi
                ? "उत्पाद जोड़ने के लिए एडमिन KYC सत्यापन आवश्यक है"
                : "Admin KYC verification is required before adding products"
              : undefined
          }
          className="flex items-center justify-center gap-2 bg-kridha-primary hover:bg-kridha-primary-hover disabled:opacity-50 disabled:cursor-not-allowed text-white px-4 py-2.5 rounded-xl font-semibold shadow-sm transition min-h-[44px] w-full sm:w-auto"
        >
          <Plus className="w-5 h-5" />
          <span>{t("add_product")}</span>
        </button>
      </div>

      {/* Clear KYC Pending / Unverified Notice (explains why POST /api/products/mine returns 403) */}
      {isUnverified && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          {profileStatus === "PENDING" ? (
            <Clock className="w-5 h-5 text-amber-700 dark:text-amber-400 flex-shrink-0 mt-0.5" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
          )}
          <div className="text-xs sm:text-sm space-y-1">
            <p className="font-bold text-amber-900 dark:text-amber-200">
              {profileStatus === "PENDING"
                ? hi
                  ? "स्टोर KYC सत्यापन लंबित है"
                  : "Store KYC Verification Pending"
                : hi
                  ? "स्टोर खाता सत्यापित नहीं है"
                  : "Store Account Not Verified"}
            </p>
            <p className="text-amber-800 dark:text-amber-300/90 leading-relaxed">
              {profileStatus === "PENDING"
                ? hi
                  ? "आपकी दुकान अभी एडमिन जांच के अधीन है। KYC सत्यापित होते ही आप नए उत्पाद जोड़ सकेंगे।"
                  : "Your store profile is currently under admin KYC review. You will be able to add and publish products as soon as an admin verifies your store."
                : hi
                  ? "वर्तमान में आपका स्टोर उत्पाद सूचीबद्ध करने के लिए सक्रिय नहीं है। विवरण के लिए अपने विक्रेता डैशबोर्ड की जाँच करें।"
                  : "Your store profile is currently not active for listing products. Check your Seller Dashboard for verification details."}
            </p>
            <Link
              href="/seller/dashboard"
              className="inline-block text-xs font-semibold text-kridha-primary hover:underline pt-0.5"
            >
              {hi ? "विक्रेता डैशबोर्ड पर KYC स्थिति देखें →" : "View KYC status on Seller Dashboard →"}
            </Link>
          </div>
        </div>
      )}

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400 dark:text-gray-500" />
        <input
          placeholder={t("search_placeholder")}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full pl-11 pr-4 py-2.5 rounded-xl border border-border-DEFAULT dark:border-border-dark bg-[var(--color-surface)] dark:bg-surface-dark text-[var(--color-text)] placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:ring-2 focus:ring-kridha-primary/30 focus:border-kridha-primary outline-none transition"
        />
      </div>

      {/* Product grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
        {isLoading &&
          Array.from({ length: 6 }).map((_, i) => <SkeletonRow key={i} />)}
        {!isLoading && filtered.length === 0 && (
          <div className="col-span-full py-10 flex flex-col items-center text-muted-DEFAULT dark:text-muted-dark text-center gap-2">
            <PackageX className="w-12 h-12 opacity-60" />
            <div className="text-sm font-medium">{t("no_products")}</div>
            {isVerified && (
              <button
                type="button"
                onClick={() => setIsAddOpen(true)}
                className="mt-1 px-4 py-2 rounded-lg bg-kridha-primary text-white text-xs font-semibold hover:bg-kridha-primary-hover"
              >
                + {t("add_product")}
              </button>
            )}
          </div>
        )}

        {!isLoading &&
          filtered.map((p) => {
            const heroSrc = resolveProductImages(
              p.imageUrls,
              p.category,
              p.id,
            )[0];
            return (
              <div
                key={p.id}
                className="relative bg-[var(--color-surface)] dark:bg-surface-dark border border-border-DEFAULT dark:border-border-dark rounded-2xl overflow-hidden transition-all duration-200 hover:shadow-md group flex flex-col"
              >
                <div className="relative w-full aspect-[4/3] bg-gray-100 dark:bg-gray-900 overflow-hidden">
                  <Image
                    src={heroSrc}
                    alt={p.nameEn}
                    fill
                    unoptimized={heroSrc.endsWith(".svg")}
                    sizes="(max-width:480px) 100vw, (max-width:1024px) 50vw, 33vw"
                    className="object-cover object-center transition-transform duration-200 group-hover:scale-105"
                  />

                  {p.imageUrls?.length > 1 && (
                    <span className="absolute top-2 right-2 bg-black/70 text-white text-xs px-2 py-0.5 rounded">
                      +{p.imageUrls.length - 1}
                    </span>
                  )}
                </div>

                <div className="flex-1 flex flex-col justify-between p-4 space-y-2">
                  <div>
                    <h3 className="text-base font-semibold text-[var(--color-text)] line-clamp-1">
                      {hi ? p.nameHi || p.nameEn : p.nameEn}
                    </h3>
                    {p.description && (
                      <p className="text-xs text-muted-DEFAULT dark:text-muted-dark mt-0.5 line-clamp-2">
                        {p.description}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 text-xs mt-3">
                      <StockBadge available={p.available} />
                      <span className="text-muted-DEFAULT dark:text-muted-dark">
                        {p.unit}
                      </span>
                      <span className="text-muted-DEFAULT dark:text-muted-dark min-w-fit">
                        {`${t("min_order")}: ${p.minOrderQuantity}`}
                      </span>
                    </div>
                  </div>

                  <div className="flex gap-2 pt-3">
                    <button
                      type="button"
                      title="Edit"
                      aria-label="Edit"
                      onClick={async () => {
                        const res = await api.get(`/products/mine/${p.id}`);
                        setEditingProduct(res.data.data);
                      }}
                      className="flex-1 flex justify-center items-center rounded-lg h-9 bg-background-DEFAULT dark:bg-gray-900 border border-border-DEFAULT dark:border-border-dark hover:border-kridha-primary hover:bg-kridha-secondary/50 dark:hover:bg-kridha-primary/15 transition"
                    >
                      <Pencil className="w-4 h-4 text-kridha-primary" />
                    </button>
                    <button
                      type="button"
                      title="Delete"
                      aria-label="Delete"
                      onClick={() =>
                        setDeletingProduct({ id: p.id, nameEn: p.nameEn })
                      }
                      className="flex-1 flex justify-center items-center rounded-lg h-9 bg-background-DEFAULT dark:bg-gray-900 border border-border-DEFAULT dark:border-border-dark hover:border-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 transition"
                    >
                      <Trash2 className="w-4 h-4 text-red-600 dark:text-red-400" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
      </div>

      <AddProductModal
        open={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        onSave={() => {
          invalidate();
          setIsAddOpen(false);
        }}
      />
      {editingProduct && (
        <EditProductModal
          key={editingProduct.id}
          open={true}
          product={editingProduct}
          onClose={() => setEditingProduct(null)}
          onSave={() => {
            invalidate();
            setEditingProduct(null);
          }}
        />
      )}
      {deletingProduct && (
        <DeleteProductModal
          open={true}
          productId={deletingProduct.id}
          productName={deletingProduct.nameEn}
          onClose={() => setDeletingProduct(null)}
          onConfirm={() => {
            invalidate();
            setDeletingProduct(null);
          }}
        />
      )}
    </div>
  );
}
