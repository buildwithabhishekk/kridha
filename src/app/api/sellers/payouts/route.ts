/**
 * GET /api/sellers/payouts
 * Returns the authenticated seller's payout ledger and aggregate earnings breakdown.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { roundMoney } from "@/lib/pricing";

export const GET = withLogger(async (req: NextRequest) => {
  try {
    const user = await requireRole(req, "SELLER");

    const [payouts, profile] = await Promise.all([
      prisma.payout.findMany({
        where: { sellerId: user.userId },
        include: {
          subOrder: {
            select: {
              id: true,
              shortId: true,
              totalAmount: true,
              platformFee: true,
              advanceAmount: true,
              status: true,
              createdAt: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      prisma.sellerProfile.findUnique({
        where: { userId: user.userId },
        select: { bankVerified: true, bankName: true, profileStatus: true },
      }),
    ]);

    let pendingAmount = 0;
    let processingAmount = 0;
    let paidAmount = 0;

    for (const p of payouts) {
      if (p.status === "PENDING") pendingAmount += p.amount;
      else if (p.status === "PROCESSING") processingAmount += p.amount;
      else if (p.status === "PAID") paidAmount += p.amount;
    }

    return NextResponse.json({
      success: true,
      data: {
        payouts,
        summary: {
          totalEarned: roundMoney(pendingAmount + processingAmount + paidAmount),
          pendingAmount: roundMoney(pendingAmount),
          processingAmount: roundMoney(processingAmount),
          paidAmount: roundMoney(paidAmount),
          count: payouts.length,
        },
        bank: {
          bankVerified: profile?.bankVerified ?? false,
          bankName: profile?.bankName ?? null,
          profileStatus: profile?.profileStatus ?? "PENDING",
        },
      },
    });
  } catch (err) {
    return handleError(err);
  }
}, "seller.payouts");
