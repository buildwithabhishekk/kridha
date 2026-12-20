import { getUser } from "@/lib/get-user";
import { AddToSavedProductsSchema, GetSavedProductsSchema } from "@/schemas";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { handleError } from "@/lib/handleError";
import { ERR } from "@/lib/errors";

export async function GET(req: NextRequest) {
  try {
    const user = await getUser(req);
    const q = GetSavedProductsSchema.parse(
      Object.fromEntries(req.nextUrl.searchParams),
    );

    const safePage = Math.max(1, q.page ?? 1);
    const safeLimit = Math.min(50, Math.max(1, q.limit ?? 20));

    const whereClause = {
      userId: user.userId,
      ...(q.type ? { type: q.type } : {}),
      ...(q.productId ? { productId: q.productId } : {}),
    };

    const [saved, total] = await Promise.all([
      prisma.savedProduct.findMany({
        where: whereClause,
        include: {
          product: {
            include: {
              priceTiers: true,
              deals: {
                where: {
                  status: "ACTIVE",
                  expiresAt: { gt: new Date() },
                },
                take: 1,
              },
            },
          },
        },
        skip: (safePage - 1) * safeLimit,
        take: safeLimit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.savedProduct.count({ where: whereClause }),
    ]);

    const firstMatch = q.productId ? saved[0] : undefined;

    return NextResponse.json({
      success: true,
      data: {
        saved,
        ...(q.productId
          ? {
              isSaved: Boolean(firstMatch),
              savedId: firstMatch?.id ?? null,
            }
          : {}),
        meta: {
          page: safePage,
          limit: safeLimit,
          total,
          hasMore: (safePage - 1) * safeLimit + saved.length < total,
        },
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await getUser(req);
    const body = AddToSavedProductsSchema.parse(await req.json());

    const product = await prisma.product.findUnique({
      where: {
        id: body.productId,
        productStatus: "ACTIVE",
        deletedAt: null,
      },
    });
    if (!product) throw ERR.PRODUCT_NOT_FOUND;

    const existing = await prisma.savedProduct.findUnique({
      where: {
        userId_productId_type: {
          userId: user.userId,
          productId: body.productId,
          type: body.type,
        },
      },
    });
    if (existing) throw ERR.ALREADY_SAVED;

    const saved = await prisma.savedProduct.create({
      data: {
        userId: user.userId,
        productId: body.productId,
        type: body.type,
      },
    });
    return NextResponse.json(
      {
        success: true,
        data: { saved },
      },
      { status: 201 },
    );
  } catch (err) {
    return handleError(err);
  }
}
