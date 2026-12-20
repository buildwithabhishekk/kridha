import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import {
  AddDealToProductInput,
  EditDealToProductInput,
  GetProductsInput,
  GetSellerDealsInput,
} from "@/schemas";
import { withCache, cacheInvalidate, CK, TTL } from "@/lib/redis";
import { productRepo } from "@/repo/product.repo";

export const dealService = {
  async add(productId: string, sellerId: string, input: AddDealToProductInput) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw ERR.PRODUCT_NOT_FOUND;
    if (product.sellerId !== sellerId) throw ERR.FORBIDDEN;

    const existing = await prisma.deal.findFirst({
      where: { productId, status: "ACTIVE", expiresAt: { gt: new Date() } },
    });
    if (existing) throw ERR.DEAL_EXISTS;

    if (input.expiresAt <= new Date()) throw ERR.INVALID_EXPIRY_TIME;

    const deal = await prisma.deal.create({
      data: {
        productId,
        sellerId,
        discountPercent: input.discountPercent,
        expiresAt: input.expiresAt,
        status: "ACTIVE",
      },
    });

    await Promise.all([
      cacheInvalidate.deals(),
      cacheInvalidate.product(productId, sellerId),
    ]);
    return deal;
  },

  async edit(
    productId: string,
    sellerId: string,
    input: EditDealToProductInput,
  ) {
    const product = await prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw ERR.PRODUCT_NOT_FOUND;
    if (product.sellerId !== sellerId) throw ERR.FORBIDDEN;

    const deal = await prisma.deal.findFirst({
      where: { productId, status: "ACTIVE", expiresAt: { gt: new Date() } },
    });
    if (!deal) throw ERR.NO_ACTIVE_DEAL;

    if (input.expiresAt && input.expiresAt <= new Date()) {
      throw ERR.INVALID_EXPIRY_TIME;
    }

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: {
        ...(input.discountPercent !== undefined
          ? { discountPercent: input.discountPercent }
          : {}),
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt }
          : {}),
      },
    });

    await Promise.all([
      cacheInvalidate.deals(),
      cacheInvalidate.product(productId, sellerId),
    ]);
    return updated;
  },

  async remove(productId: string, sellerId: string) {
    const deal = await prisma.deal.findFirst({
      where: { productId, status: "ACTIVE" },
    });
    if (!deal) throw ERR.NO_ACTIVE_DEAL;
    if (deal.sellerId !== sellerId) throw ERR.FORBIDDEN;

    const updated = await prisma.deal.update({
      where: { id: deal.id },
      data: { status: "EXPIRED" },
    });

    await Promise.all([
      cacheInvalidate.deals(),
      cacheInvalidate.product(productId, sellerId),
    ]);
    return updated;
  },

  async listMine(sellerId: string, input: GetSellerDealsInput) {
    const safePage = Math.max(1, input.page ?? 1);
    const safeLimit = Math.min(50, Math.max(1, input.limit ?? 20));

    const statusFilter =
      input.status === "active"
        ? { status: "ACTIVE" as const }
        : input.status === "expired"
          ? { status: "EXPIRED" as const }
          : {};

    return prisma.deal.findMany({
      where: { sellerId, ...statusFilter },
      include: {
        product: {
          include: { priceTiers: true },
        },
      },
      skip: (safePage - 1) * safeLimit,
      take: safeLimit,
      orderBy: { createdAt: "desc" },
    });
  },

  async listActiveDealsNearby(lat: number, lng: number, radius: number) {
    const cacheKey = CK.dealsList(lat, lng, radius);
    return withCache(cacheKey, TTL.DEALS_LIST, () =>
      productRepo.findNearby(
        {
          lat,
          lng,
          radius,
          dealActive: true,
          limit: 50,
          page: 1,
        } as GetProductsInput,
        undefined,
      ),
    );
  },
};
