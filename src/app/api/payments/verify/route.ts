/**
 * POST /api/payments/verify
 * Verifies Razorpay Checkout's client callback signature, amount, and INR currency
 * server-side, then atomically confirms the buyer's PENDING SubOrder(s).
 * Idempotent with `POST /api/webhooks/razorpay` (whichever arrives first wins cleanly).
 */

import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { VerifyPaymentSchema } from "@/schemas";
import { paymentService } from "@/services/payment.service";

export const POST = withLogger(async (req: NextRequest) => {
  try {
    const user = await getUser(req);
    const body = VerifyPaymentSchema.parse(await req.json());
    const result = await paymentService.verifyAdvanceCheckout(
      user.userId,
      body,
    );
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return handleError(err);
  }
}, "payment.verify");
