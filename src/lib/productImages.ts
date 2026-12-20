/**
 * Resolves product images cleanly across catalog cards and detail galleries.
 * Uses seller-uploaded Cloudinary URLs when available; falls back to crisp local
 * commodity artwork (`public/images/products/*.svg`) so products never show a generic emoji.
 */

const SLUG_IMAGE_MAP: Array<[string, string]> = [
  ["basmati-rice", "/images/products/basmati-rice.svg"],
  ["wheat-flour-atta", "/images/products/wheat-flour-atta.svg"],
  ["mustard-oil", "/images/products/mustard-oil.svg"],
  ["toor-dal", "/images/products/toor-dal.svg"],
  ["desi-ghee", "/images/products/desi-ghee.svg"],
  ["turmeric-powder", "/images/products/turmeric-powder.svg"],
  ["potato-bulk", "/images/products/potato-bulk.svg"],
  ["sugar-m30", "/images/products/sugar-m30.svg"],
];

const CATEGORY_IMAGE_MAP: Record<string, string> = {
  GRAINS: "/images/products/basmati-rice.svg",
  FLOUR: "/images/products/wheat-flour-atta.svg",
  OIL: "/images/products/mustard-oil.svg",
  PULSES: "/images/products/toor-dal.svg",
  DAIRY: "/images/products/desi-ghee.svg",
  SPICES: "/images/products/turmeric-powder.svg",
  VEGETABLES: "/images/products/potato-bulk.svg",
  FRUITS: "/images/products/fruits.svg",
  BEVERAGES: "/images/products/beverages.svg",
  OTHER: "/images/products/sugar-m30.svg",
};

/**
 * Returns the primary and gallery image URLs for a product, always guaranteeing
 * at least one valid product image.
 */
export function resolveProductImages(
  imageUrls: string[] | null | undefined,
  category: string,
  productIdOrName?: string,
): string[] {
  const valid = (imageUrls ?? []).filter(
    (u) => typeof u === "string" && u.trim().length > 0,
  );
  if (valid.length > 0) return valid;

  const key = (productIdOrName ?? "").toLowerCase();
  for (const [slug, path] of SLUG_IMAGE_MAP) {
    if (key.includes(slug)) return [path];
  }

  return [CATEGORY_IMAGE_MAP[category] ?? "/images/products/basmati-rice.svg"];
}
