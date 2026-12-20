import { NextRequest, NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { requireRole } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { VerifyOtpSchema } from "@/schemas";
import { paymentService } from "@/services/payment.service";

export const POST = withLogger<{ id: string }>(
  async (req: NextRequest, { params }) => {
    try {
      const user = await requireRole(req, Role.SELLER);
      const { id } = await params;
      const body = VerifyOtpSchema.parse(await req.json());
      const result = await paymentService.verifyOtp(id, user.userId, body.otp);
      return NextResponse.json({
        success: true,
        data: {
          id: result.subOrder.id,
          shortId: result.subOrder.shortId,
          status: "COMPLETED",
        },
        payoutId: result.payoutId,
      });
    } catch (err) {
      return handleError(err);
    }
  },
  "orders.verify_otp",
);
