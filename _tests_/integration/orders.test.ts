/**
 * Integration tests executed against a live local/staging Next.js server.
 *
 * Prerequisites:
 *   1. Docker Postgres & Redis running + `npx prisma db seed` executed
 *   2. App server running in another terminal (`npm run dev` or `npm run start`)
 *   3. Run: `npm run test:integration`
 */

import "dotenv/config";
import request from "supertest";
import crypto from "crypto";
import { pgPool, prisma } from "@/lib/db";

const BASE_URL = process.env.TEST_BASE_URL ?? "http://localhost:3000";

function makeHmac(body: string): string {
  return crypto
    .createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET ?? "test-secret")
    .update(body)
    .digest("hex");
}

async function assertServerReachable(): Promise<void> {
  try {
    const res = await fetch(`${BASE_URL}/api/health`);
    if (!res.ok && res.status !== 503) {
      throw new Error(`Unexpected health status: ${res.status}`);
    }
  } catch {
    throw new Error(
      `Integration tests require a running server at ${BASE_URL}. ` +
        `Start "npm run dev" in another terminal (with Docker Postgres running + seeded), ` +
        `or run "npm run test:unit" for offline unit tests.`,
    );
  }
}

async function loginAndGetCookie(phone: string, pin: string): Promise<string> {
  const res = await request(BASE_URL)
    .post("/api/auth/login")
    .send({ phone, pin });
  const raw = res.headers["set-cookie"];
  const setCookie = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? [raw]
      : [];
  const access = setCookie.find((c) => c.startsWith("kridha_access="));
  if (!access) {
    throw new Error(
      `Login failed for ${phone} (status ${res.status}). Ensure "npx prisma db seed" has been run.`,
    );
  }
  return access.split(";")[0];
}

const createdOrderIds: string[] = [];
const createdWebhookKeys: string[] = [];
let tempProductId: string | null = null;

beforeAll(async () => {
  await assertServerReachable();
}, 15_000);

afterAll(async () => {
  try {
    if (createdOrderIds.length > 0) {
      const subs = await prisma.subOrder.findMany({
        where: { orderId: { in: createdOrderIds } },
        select: { id: true },
      });
      const subIds = subs.map((s) => s.id);
      if (subIds.length > 0) {
        await prisma.payment.deleteMany({
          where: { subOrderId: { in: subIds } },
        });
        await prisma.orderStatusHistory.deleteMany({
          where: { subOrderId: { in: subIds } },
        });
        await prisma.orderItem.deleteMany({
          where: { subOrderId: { in: subIds } },
        });
        await prisma.subOrder.deleteMany({ where: { id: { in: subIds } } });
      }
      await prisma.order.deleteMany({ where: { id: { in: createdOrderIds } } });
    }

    if (tempProductId) {
      await prisma.priceTier.deleteMany({
        where: { productId: tempProductId },
      });
      await prisma.product.deleteMany({ where: { id: tempProductId } });
    }

    if (createdWebhookKeys.length > 0) {
      await prisma.webhookLog.deleteMany({
        where: { razorpayPaymentId: { in: createdWebhookKeys } },
      });
    }
  } finally {
    await prisma.$disconnect();
    await pgPool.end();
  }
});

describe("POST /api/orders — concurrent inventory", () => {
  it("returns exactly one 201 and one 409 when two buyers race for the last unit", async () => {
    const seller = await prisma.user.findUnique({
      where: { phone: "9876540001" },
      select: { id: true },
    });
    if (!seller) {
      throw new Error(
        'Seeded seller "9876540001" not found — run "npx prisma db seed" first.',
      );
    }

    // Seeded evening window is active 7 days/week (Mon–Sun)
    const pickupWindow = await prisma.pickupWindow.findFirst({
      where: { sellerId: seller.id, deletedAt: null },
      orderBy: { id: "asc" },
    });
    if (!pickupWindow) {
      throw new Error("Seeded pickup window not found for seller 9876540001.");
    }

    // Self-contained temporary product: 1 unit available, price ₹1200 (>= ₹1000 minOrderAmount)
    tempProductId = `test-race-prod-${Date.now()}`;
    await prisma.$executeRaw`
      INSERT INTO "Product" (
        "id", "sellerId", "nameEn", "nameHi", "description",
        "category", "isBranded", "unit", "unitIncrement",
        "minOrderQuantity", "maxOrderQuantity", "available",
        "imageUrls", "latitude", "longitude", "city",
        "productStatus", "updatedAt"
      ) VALUES (
        ${tempProductId},
        ${seller.id},
        'Concurrency Race Test Sack',
        'टेस्ट बोरी',
        'Temporary product created by integration test',
        'GRAINS'::"ProductCategory",
        false,
        'KG'::"ProductUnit",
        1,
        1,
        10,
        1,
        ARRAY['/images/products/basmati-rice.svg']::TEXT[],
        26.713254,
        83.330011,
        'Gorakhpur',
        'ACTIVE'::"ProductStatus",
        NOW()
      )
    `;
    await prisma.priceTier.create({
      data: {
        id: `test-tier-${tempProductId}`,
        productId: tempProductId,
        minQty: 1,
        maxQty: null,
        pricePerUnit: 1200,
      },
    });

    // Pick a future date matching one of the window's active IST weekdays
    const pickupDateObj = new Date(Date.now() + 2 * 24 * 3_600_000);
    for (let offset = 1; offset <= 7; offset++) {
      const cand = new Date(Date.now() + offset * 24 * 3_600_000);
      const istDay = new Date(cand.getTime() + 5.5 * 3_600_000).getUTCDay();
      const isoDay = istDay === 0 ? 7 : istDay;
      if (pickupWindow.daysActive.includes(isoDay)) {
        pickupDateObj.setTime(cand.getTime());
        break;
      }
    }
    const pickupDate = pickupDateObj.toISOString();

    const [cookie1, cookie2] = await Promise.all([
      loginAndGetCookie("9876540010", "1234"),
      loginAndGetCookie("9876540011", "1234"),
    ]);

    const payload = {
      items: [
        {
          productId: tempProductId,
          quantity: 1,
          pickupWindowId: pickupWindow.id,
          pickupDate,
        },
      ],
    };

    const [r1, r2] = await Promise.all([
      request(BASE_URL)
        .post("/api/orders")
        .set("Cookie", cookie1)
        .send(payload),
      request(BASE_URL)
        .post("/api/orders")
        .set("Cookie", cookie2)
        .send(payload),
    ]);

    for (const r of [r1, r2]) {
      const ordId = r.body?.data?.order?.id;
      if (typeof ordId === "string") createdOrderIds.push(ordId);
    }

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const failed = [r1, r2].find((r) => r.status === 409)!;
    expect(failed.body.code).toBe("INSUFFICIENT_STOCK");

    // INV-01: available must be exactly 0, never negative
    const product = await prisma.product.findUnique({
      where: { id: tempProductId },
    });
    expect(Number(product!.available)).toBe(0);
  }, 20_000);
});

describe("POST /api/webhooks/razorpay — idempotency", () => {
  it("processes first event and ignores exact concurrent duplicate (INV-03)", async () => {
    const paymentId = `pay_test_idem_${Date.now()}`;
    // `payment.captured` stores raw `paymentId` in WebhookLog (see src/lib/razorpay.ts)
    const idempotencyKey = paymentId;
    createdWebhookKeys.push(idempotencyKey);

    const body = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: paymentId,
            order_id: "order_no_match",
            amount: 10000,
            currency: "INR",
          },
        },
      },
    });
    const sig = makeHmac(body);

    const sendWebhook = () =>
      request(BASE_URL)
        .post("/api/webhooks/razorpay")
        .set("x-razorpay-signature", sig)
        .set("content-type", "application/json")
        .send(body);

    const [r1, r2] = await Promise.all([sendWebhook(), sendWebhook()]);

    // Both must return 200 — Razorpay never retries on 200
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);

    // WebhookLog stores the event-namespaced idempotency key exactly once
    const logs = await prisma.webhookLog.findMany({
      where: { razorpayPaymentId: idempotencyKey },
    });
    expect(logs.length).toBe(1);
  }, 15_000);
});

describe("POST /api/auth/login", () => {
  it("sets HttpOnly auth cookies and readable locale cookie on success", async () => {
    const res = await request(BASE_URL)
      .post("/api/auth/login")
      .send({ phone: "9876540099", pin: "1234" });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.user.roles).toContain("BUYER");

    const raw = res.headers["set-cookie"];
    const cookies = Array.isArray(raw)
      ? raw
      : typeof raw === "string"
        ? [raw]
        : [];

    expect(
      cookies.some(
        (c) => c.includes("kridha_access=") && c.includes("HttpOnly"),
      ),
    ).toBe(true);
    expect(
      cookies.some(
        (c) => c.includes("kridha_refresh=") && c.includes("HttpOnly"),
      ),
    ).toBe(true);
    expect(
      cookies.some(
        (c) => c.includes("kridha_lang=") && !c.includes("HttpOnly"),
      ),
    ).toBe(true);
  });
});

describe("GET /api/products — public access", () => {
  it("returns seeded Gorakhpur products with numeric distance_km without auth", async () => {
    const res = await request(BASE_URL).get(
      "/api/products?lat=26.713&lng=83.330&radius=25",
    );

    expect(res.status).toBe(200);
    expect(res.body.data.products).toBeInstanceOf(Array);
    expect(res.body.data.products.length).toBeGreaterThan(0);
    expect(typeof res.body.data.products[0].distance_km).toBe("number");
  });
});
