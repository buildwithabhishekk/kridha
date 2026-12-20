/**
 * GET / POST /api/cron/transfer-advances
 * Vercel Cron invokes `GET` with `Authorization: Bearer <CRON_SECRET>`.
 * 1. Moves PENDING payouts for COMPLETED SubOrders → PROCESSING.
 * 2. Creates idempotent seller payouts for no-show SubOrders (`cancelledBy: "CRON"`).
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { verifyCronAuth } from "@/lib/cronAuth";
import { handleError } from "@/lib/handleError";

async function run(req: NextRequest) {
  try {
    verifyCronAuth(req);

    const now = new Date();
    const batch = await prisma.payout.updateMany({
      where: {
        status: "PENDING",
        subOrder: { status: "COMPLETED" },
      },
      data: { status: "PROCESSING", processedAt: now },
    });

    const noShowSubs = await prisma.subOrder.findMany({
      where: {
        status: "CANCELLED",
        cancelledBy: "CRON",
        payout: null,
        advanceAmount: { gt: 0 },
      },
      select: { id: true, sellerId: true, advanceAmount: true },
    });

    let noShowPayouts = 0;
    if (noShowSubs.length > 0) {
      // skipDuplicates ensures concurrent cron triggers never fail on Payout.subOrderId @unique
      const created = await prisma.payout.createMany({
        data: noShowSubs.map((sub) => ({
          subOrderId: sub.id,
          sellerId: sub.sellerId,
          amount: sub.advanceAmount,
          status: "PROCESSING" as const,
          processedAt: now,
        })),
        skipDuplicates: true,
      });
      noShowPayouts = created.count;
    }

    logger.info(
      { processing: batch.count, noShowPayouts },
      "cron.transfer_advances",
    );
    return NextResponse.json({
      success: true,
      data: { processing: batch.count, noShowPayouts },
    });
  } catch (err) {
    return handleError(err);
  }
}

export const GET = run;
export const POST = run;
