import { NextRequest, NextResponse } from "next/server";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { CancelOrderSchema } from "@/schemas";
import { orderService } from "@/services/order.service";

export const PATCH = withLogger<{ id: string }>(
  async (req: NextRequest, { params }) => {
    try {
      const user = await getUser(req);
      const { id } = await params;
      const body = await req.json().catch(() => ({}));
      const { reason } = CancelOrderSchema.parse(body);
      const result = await orderService.cancel(id, user.userId, reason);
      return NextResponse.json({
        success: true,
        data: {
          subOrder: { id, status: "CANCELLED" },
          refundAmount: result.refundAmount,
          refundStatus: result.refundStatus,
        },
      });
    } catch (err) {
      return handleError(err);
    }
  },
  "orders.cancel",
);
