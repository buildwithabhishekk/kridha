/**
 * GET /api/orders/[id]
 *
 * Security invariant (C1 / INV-05):
 * - Accessible only to the order's buyer, the SubOrder's seller, or an ADMIN.
 * - `deliveryOtp` is a buyer-only handoff secret and MUST be stripped for sellers
 *   and admins so a seller cannot self-verify OTP and claim payouts without handoff.
 */

import { ERR } from "@/lib/errors";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { orderRepo } from "@/repo/order.repo";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const user = await getUser(req);
    const { id } = await params;
    const subOrder = await orderRepo.findSubOrderById(id);
    if (!subOrder) throw ERR.SUBORDER_NOT_FOUND;

    const isBuyer = subOrder.order.buyerId === user.userId;
    const isSeller = subOrder.sellerId === user.userId;
    const isAdmin = user.roles.includes("ADMIN");

    if (!isBuyer && !isSeller && !isAdmin) {
      throw ERR.FORBIDDEN;
    }

    // Never expose buyer's handoff OTP to seller or admin callers
    const safeSubOrder = isBuyer
      ? subOrder
      : { ...subOrder, deliveryOtp: null };

    return NextResponse.json({ success: true, data: safeSubOrder });
  } catch (err) {
    return handleError(err);
  }
}
