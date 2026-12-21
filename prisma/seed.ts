/**
 * Idempotent, deterministic DEV-ONLY seed script for Kridha.
 *
 * Safety invariants:
 * - Hard-aborts if `NODE_ENV === "production"` or `VERCEL_ENV === "production"`
 *   so it can never mutate or wipe a production Supabase instance.
 * - Never executes destructive `deleteMany()` across existing tables. Every entity
 *   uses deterministic IDs / unique keys with `upsert` so running `npx prisma db seed`
 *   twice produces the exact same clean demo state with zero duplicate rows.
 *
 * Demo credentials (PIN for all accounts: 1234):
 * - Primary Buyer (matches integration tests): 9876540099
 * - Concurrency Test Buyers:                   9876540010, 9876540011
 * - Verified Sellers (5 local UP stores):      9876540001 .. 9876540005
 */

import "dotenv/config";
import {
  PrismaClient,
  Role,
  Language,
  BusinessType,
  ProductCategory,
  ProductUnit,
  DealStatus,
  SellerStatus,
  KycStatus,
} from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import * as argon2 from "argon2";

if (
  process.env.NODE_ENV === "production" ||
  process.env.VERCEL_ENV === "production"
) {
  throw new Error(
    "Refusing to run prisma/seed.ts in production! Seeding is strictly for local/dev environments.",
  );
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL!,
  }),
});

interface SellerSeed {
  phone: string;
  name: string;
  storeName: string;
  street: string;
  city: string;
  pinCode: string;
  lat: number;
  lng: number;
  businessType: BusinessType;
  panNumber: string;
  ifscCode: string;
  bankName: string;
  accountNumber: string;
  rating: number;
  ratingCount: number;
}

const SELLERS: SellerSeed[] = [
  {
    phone: "9876540001",
    name: "Ram Kisan Sharma",
    storeName: "Sharma Grain Traders",
    street: "14 Mandi Road, Civil Lines",
    city: "Gorakhpur",
    pinCode: "273001",
    lat: 26.7588,
    lng: 83.3697,
    businessType: BusinessType.PROPRIETORSHIP,
    panNumber: "AASPS1001F",
    ifscCode: "SBIN0001234",
    bankName: "State Bank of India",
    accountNumber: "100020003001",
    rating: 4.7,
    ratingCount: 84,
  },
  {
    phone: "9876540002",
    name: "Mohd Salim Khan",
    storeName: "Khan Mustard Oil Mill",
    street: "23 Mill Quarter, Near Bus Stand",
    city: "Gorakhpur",
    pinCode: "273002",
    lat: 26.7421,
    lng: 83.3542,
    businessType: BusinessType.INDIVIDUAL,
    panNumber: "BKLTM1002F",
    ifscCode: "PUNB0123400",
    bankName: "Punjab National Bank",
    accountNumber: "100020003002",
    rating: 4.5,
    ratingCount: 62,
  },
  {
    phone: "9876540003",
    name: "Suresh Yadav",
    storeName: "Yadav Dairy Farm",
    street: "7 Dairy Colony, Pipraich Road",
    city: "Pipraich",
    pinCode: "273152",
    lat: 26.8264,
    lng: 83.5306,
    businessType: BusinessType.PARTNERSHIP,
    panNumber: "CMRVY1003F",
    ifscCode: "HDFC0000123",
    bankName: "HDFC Bank",
    accountNumber: "100020003003",
    rating: 4.8,
    ratingCount: 110,
  },
  {
    phone: "9876540004",
    name: "Deepak Gupta",
    storeName: "Gupta Flour Mill",
    street: "45 Industrial Area, Phase 1",
    city: "Sahjanwa",
    pinCode: "273209",
    lat: 26.7463,
    lng: 83.1972,
    businessType: BusinessType.PROPRIETORSHIP,
    panNumber: "DGJKG1004F",
    ifscCode: "UTIB0001234",
    bankName: "Axis Bank",
    accountNumber: "100020003004",
    rating: 4.4,
    ratingCount: 45,
  },
  {
    phone: "9876540005",
    name: "Rajan Verma",
    storeName: "Verma Spice Centre",
    street: "8 Spice Bazaar, Old Market",
    city: "Deoria",
    pinCode: "274001",
    lat: 26.5024,
    lng: 83.7791,
    businessType: BusinessType.INDIVIDUAL,
    panNumber: "EKNSV1005F",
    ifscCode: "UBIN0123456",
    bankName: "Union Bank",
    accountNumber: "100020003005",
    rating: 4.6,
    ratingCount: 73,
  },
];

interface ProductTemplate {
  slug: string;
  category: ProductCategory;
  nameEn: string;
  nameHi: string;
  description: string;
  isBranded: boolean;
  unit: ProductUnit;
  unitIncrement: number;
  minOrderQuantity: number;
  maxOrderQuantity: number;
  available: number;
  basePrice: number;
  bulkPrice: number;
  hasDeal: boolean;
  discountPercent?: number;
}

const CATALOG: ProductTemplate[] = [
  {
    slug: "basmati-rice",
    category: "GRAINS",
    nameEn: "Basmati Rice (1121 Sella)",
    nameHi: "बासमती चावल (1121 सेला)",
    description: "Long-grain aged basmati rice direct from Gorakhpur mandi.",
    isBranded: false,
    unit: "KG",
    unitIncrement: 5,
    minOrderQuantity: 20,
    maxOrderQuantity: 1000,
    available: 1200,
    basePrice: 82,
    bulkPrice: 74,
    hasDeal: true,
    discountPercent: 10,
  },
  {
    slug: "wheat-flour-atta",
    category: "FLOUR",
    nameEn: "Chakki Fresh Wheat Flour (Atta)",
    nameHi: "चक्की फ्रेश गेहूं का आटा",
    description: "Stone-milled sharbati wheat atta packed in 25kg/50kg sacks.",
    isBranded: true,
    unit: "KG",
    unitIncrement: 5,
    minOrderQuantity: 25,
    maxOrderQuantity: 1000,
    available: 900,
    basePrice: 34,
    bulkPrice: 30,
    hasDeal: false,
  },
  {
    slug: "mustard-oil",
    category: "OIL",
    nameEn: "Kachi Ghani Mustard Oil",
    nameHi: "कच्ची घानी सरसों का तेल",
    description: "Cold-pressed pure mustard oil in 15L wholesale tins.",
    isBranded: false,
    unit: "LITRE",
    unitIncrement: 5,
    minOrderQuantity: 15,
    maxOrderQuantity: 500,
    available: 600,
    basePrice: 142,
    bulkPrice: 132,
    hasDeal: true,
    discountPercent: 8,
  },
  {
    slug: "toor-dal",
    category: "PULSES",
    nameEn: "Unpolished Toor Dal",
    nameHi: "बिना पॉलिश तुअर दाल",
    description: "Clean graded arhar dal for kirana retail.",
    isBranded: true,
    unit: "KG",
    unitIncrement: 5,
    minOrderQuantity: 10,
    maxOrderQuantity: 500,
    available: 750,
    basePrice: 118,
    bulkPrice: 108,
    hasDeal: false,
  },
  {
    slug: "desi-ghee",
    category: "DAIRY",
    nameEn: "Pure Desi Cow Ghee",
    nameHi: "शुद्ध देसी गाय का घी",
    description: "Farm-fresh bilona ghee available in bulk jars.",
    isBranded: false,
    unit: "KG",
    unitIncrement: 1,
    minOrderQuantity: 2,
    maxOrderQuantity: 100,
    available: 150,
    basePrice: 540,
    bulkPrice: 495,
    hasDeal: true,
    discountPercent: 12,
  },
  {
    slug: "turmeric-powder",
    category: "SPICES",
    nameEn: "Salem Haldi (Turmeric Powder)",
    nameHi: "हल्दी पाउडर",
    description: "High-curcumin finely ground turmeric powder.",
    isBranded: true,
    unit: "KG",
    unitIncrement: 1,
    minOrderQuantity: 5,
    maxOrderQuantity: 200,
    available: 300,
    basePrice: 165,
    bulkPrice: 148,
    hasDeal: false,
  },
  {
    slug: "potato-bulk",
    category: "VEGETABLES",
    nameEn: "Chipsona Potato (Cold Store)",
    nameHi: "चिपसोना आलू",
    description: "Sorted cold-storage potatoes in 50kg gunny bags.",
    isBranded: false,
    unit: "KG",
    unitIncrement: 10,
    minOrderQuantity: 50,
    maxOrderQuantity: 2000,
    available: 2500,
    basePrice: 24,
    bulkPrice: 20,
    hasDeal: false,
  },
  {
    slug: "sugar-m30",
    category: "OTHER",
    nameEn: "Refined M-30 Sugar",
    nameHi: "चीनी (M-30)",
    description: "Medium-crystal white sugar direct from eastern UP mills.",
    isBranded: true,
    unit: "KG",
    unitIncrement: 10,
    minOrderQuantity: 50,
    maxOrderQuantity: 2000,
    available: 1800,
    basePrice: 42,
    bulkPrice: 39,
    hasDeal: true,
    discountPercent: 5,
  },
];

const DEMO_BUYERS = [
  { phone: "9876540099", name: "Demo Buyer (Primary)", city: "Gorakhpur" },
  { phone: "9876540010", name: "Test Buyer One", city: "Gorakhpur" },
  { phone: "9876540011", name: "Test Buyer Two", city: "Deoria" },
];

async function main() {
  console.log("🌱  Kridha idempotent dev seed starting...\n");

  // 1. PlatformConfig singleton
  await prisma.platformConfig.upsert({
    where: { id: "singleton" },
    create: {
      id: "singleton",
      platformFeePercent: 2.0,
      minPlatformFee: 10,
      maxPlatformFee: 500,
      minOrderAmountPerSeller: 1000,
      advanceCapAmount: 500,
      advanceMinAmount: 100,
      advancePercent: 5.0,
      noShowPenalty: 20,
      reliabilityDecrement: 15,
    },
    update: {},
  });

  const pinHash = await argon2.hash("1234");
  const dealExpiry = new Date(Date.now() + 7 * 24 * 3_600_000);

  // 2. Demo buyers
  for (const b of DEMO_BUYERS) {
    await prisma.user.upsert({
      where: { phone: b.phone },
      update: { name: b.name, city: b.city, deletedAt: null },
      create: {
        phone: b.phone,
        pinHash,
        name: b.name,
        city: b.city,
        state: "Uttar Pradesh",
        preferredLang: Language.hi,
        roles: [Role.BUYER],
        reliabilityScore: 100,
      },
    });
  }

  // 3. Verified sellers + pickup windows + deterministic products/tiers/deals
  let productCount = 0;
  let dealCount = 0;

  for (let sIdx = 0; sIdx < SELLERS.length; sIdx++) {
    const s = SELLERS[sIdx];

    const sellerUser = await prisma.user.upsert({
      where: { phone: s.phone },
      update: {
        name: s.name,
        city: s.city,
        roles: [Role.BUYER, Role.SELLER],
        deletedAt: null,
      },
      create: {
        phone: s.phone,
        pinHash,
        name: s.name,
        city: s.city,
        state: "Uttar Pradesh",
        preferredLang: Language.hi,
        roles: [Role.BUYER, Role.SELLER],
        reliabilityScore: 100,
      },
    });

    await prisma.sellerProfile.upsert({
      where: { userId: sellerUser.id },
      update: {
        storeName: s.storeName,
        kycStatus: KycStatus.VERIFIED,
        profileStatus: SellerStatus.VERIFIED,
        bankVerified: true,
      },
      create: {
        userId: sellerUser.id,
        storeName: s.storeName,
        street: s.street,
        city: s.city,
        state: "Uttar Pradesh",
        pinCode: s.pinCode,
        latitude: s.lat,
        longitude: s.lng,
        businessType: s.businessType,
        panNumber: s.panNumber,
        kycStatus: KycStatus.VERIFIED,
        profileStatus: SellerStatus.VERIFIED,
        bankVerified: true,
        accountHolderName: s.name,
        accountNumber: s.accountNumber,
        ifscCode: s.ifscCode,
        bankName: s.bankName,
        sellerRating: s.rating,
        sellerRatingCount: s.ratingCount,
        reliabilityScore: 95,
        storeImages: [],
      },
    });

    // Deterministic pickup windows (2 per seller)
    const morningId = `seed-win-m-${sIdx + 1}`;
    const eveningId = `seed-win-e-${sIdx + 1}`;

    await prisma.pickupWindow.upsert({
      where: { id: morningId },
      update: { deletedAt: null },
      create: {
        id: morningId,
        sellerId: sellerUser.id,
        labelEn: "Morning Slot",
        labelHi: "सुबह का समय",
        startTime: "07:00",
        endTime: "11:00",
        daysActive: [1, 2, 3, 4, 5, 6],
      },
    });

    await prisma.pickupWindow.upsert({
      where: { id: eveningId },
      update: { deletedAt: null },
      create: {
        id: eveningId,
        sellerId: sellerUser.id,
        labelEn: "Evening Slot",
        labelHi: "शाम का समय",
        startTime: "16:00",
        endTime: "20:00",
        daysActive: [1, 2, 3, 4, 5, 6, 7],
      },
    });

    // Deterministic products (8 per seller = 40 products total — Supabase free-tier friendly)
    for (const tmpl of CATALOG) {
      const prodId = `seed-prod-${sIdx + 1}-${tmpl.slug}`;
      const existingProd = await prisma.product.findUnique({
        where: { id: prodId },
        select: { id: true },
      });

      const seedImagePath = `/images/products/${tmpl.slug}.svg`;
      if (!existingProd) {
        // Raw INSERT omits GENERATED ALWAYS `location` geography column
        await prisma.$executeRaw`
          INSERT INTO "Product" (
            "id", "sellerId", "nameEn", "nameHi", "description",
            "category", "isBranded", "unit", "unitIncrement",
            "minOrderQuantity", "maxOrderQuantity", "available",
            "imageUrls", "latitude", "longitude", "city",
            "productStatus", "updatedAt"
          ) VALUES (
            ${prodId},
            ${sellerUser.id},
            ${tmpl.nameEn},
            ${tmpl.nameHi},
            ${tmpl.description},
            ${tmpl.category}::"ProductCategory",
            ${tmpl.isBranded},
            ${tmpl.unit}::"ProductUnit",
            ${tmpl.unitIncrement},
            ${tmpl.minOrderQuantity},
            ${tmpl.maxOrderQuantity},
            ${tmpl.available},
            ARRAY[${seedImagePath}]::TEXT[],
            ${s.lat},
            ${s.lng},
            ${s.city},
            'ACTIVE'::"ProductStatus",
            NOW()
          )
          ON CONFLICT ("id") DO NOTHING
        `;
      } else {
        await prisma.$executeRaw`
          UPDATE "Product"
          SET "imageUrls" = ARRAY[${seedImagePath}]::TEXT[], "updatedAt" = NOW()
          WHERE "id" = ${prodId} AND COALESCE(cardinality("imageUrls"), 0) = 0
        `;
      }
      productCount++;

      // Upsert deterministic price tiers aligned strictly to `unitIncrement` steps
      const tier1MaxQty = tmpl.minOrderQuantity * 4;
      const tier2MinQty = tier1MaxQty + tmpl.unitIncrement;

      await prisma.priceTier.upsert({
        where: { id: `seed-tier-1-${prodId}` },
        update: {
          minQty: tmpl.minOrderQuantity,
          maxQty: tier1MaxQty,
          pricePerUnit: tmpl.basePrice,
        },
        create: {
          id: `seed-tier-1-${prodId}`,
          productId: prodId,
          minQty: tmpl.minOrderQuantity,
          maxQty: tier1MaxQty,
          pricePerUnit: tmpl.basePrice,
        },
      });

      await prisma.priceTier.upsert({
        where: { id: `seed-tier-2-${prodId}` },
        update: {
          minQty: tier2MinQty,
          maxQty: null,
          pricePerUnit: tmpl.bulkPrice,
        },
        create: {
          id: `seed-tier-2-${prodId}`,
          productId: prodId,
          minQty: tier2MinQty,
          maxQty: null,
          pricePerUnit: tmpl.bulkPrice,
        },
      });

      if (tmpl.hasDeal && tmpl.discountPercent) {
        await prisma.deal.upsert({
          where: { id: `seed-deal-${prodId}` },
          update: {
            discountPercent: tmpl.discountPercent,
            expiresAt: dealExpiry,
            status: DealStatus.ACTIVE,
          },
          create: {
            id: `seed-deal-${prodId}`,
            productId: prodId,
            sellerId: sellerUser.id,
            discountPercent: tmpl.discountPercent,
            expiresAt: dealExpiry,
            status: DealStatus.ACTIVE,
          },
        });
        dealCount++;
      }
    }
  }

  console.log("═══════════════════════════════════════════════════════════");
  console.log("✅  KRIDHA IDEMPOTENT DEV SEED COMPLETE");
  console.log("═══════════════════════════════════════════════════════════");
  console.log(`🏪  Verified Sellers : ${SELLERS.length} (9876540001..9876540005, PIN: 1234)`);
  console.log(`👤  Demo Buyers      : ${DEMO_BUYERS.length} (9876540099, 9876540010, 9876540011, PIN: 1234)`);
  console.log(`📦  Products         : ${productCount}`);
  console.log(`🏷️   Active Deals     : ${dealCount}`);
  console.log("═══════════════════════════════════════════════════════════\n");
}

main()
  .catch((e) => {
    console.error("❌  Seed failed:", e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
