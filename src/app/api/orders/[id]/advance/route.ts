/**
 * GET / POST /api/orders/[id]/advance
 * Returns or recreates a Razorpay advance order for a PENDING SubOrder.
 *
 * Security invariants:
 * - Enforces buyer ownership BEFORE leaking expiry (`410 ORDER_EXPIRED`) or Razorpay IDs.
 * - Triggers lazy stock release if the 15-minute payment window has elapsed.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { releaseExpiredHoldsForProduct } from "@/lib/expiry";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { paymentService } from "@/services/payment.service";

async function handleAdvance(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUser(req);
    const { id } = await params;

    const sub = await prisma.subOrder.findUnique({
      where: { id },
      include: {
        order: { select: { buyerId: true } },
        payments: { select: { status: true } },
        orderItems: { select: { productId: true }, take: 1 },
      },
    });

    if (!sub) throw ERR.SUBORDER_NOT_FOUND;
    if (sub.order.buyerId !== user.userId) throw ERR.FORBIDDEN;

    const isExpired =
      sub.status === "PENDING" &&
      sub.createdAt < new Date(Date.now() - 15 * 60_000) &&
      !sub.payments.some((p) => p.status === "PAID");

    if (isExpired) {
      const firstProductId = sub.orderItems[0]?.productId;
      if (firstProductId) {
        await releaseExpiredHoldsForProduct(firstProductId).catch(() => {});
      }

      return NextResponse.json(
        {
          success: false,
          code: "ORDER_EXPIRED",
          message: "Payment window expired. Please place a new order.",
        },
        { status: 410 },
      );
    }

    const result = await paymentService.createAdvance(id, user.userId);
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return handleError(err);
  }
}

export const GET = handleAdvance;
export const POST = handleAdvance;
