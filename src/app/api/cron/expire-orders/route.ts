/**
 * GET / POST /api/cron/expire-orders
 * Vercel Cron invokes `GET` with `Authorization: Bearer <CRON_SECRET>`.
 * 1. Expires unpaid PENDING SubOrders older than 15 minutes and restores stock.
 * 2. Marks past-deadline CONFIRMED SubOrders as buyer no-shows, restores stock,
 *    and records penalties so `transfer-advances` settles forfeited advances to sellers.
 */

import { NextRequest, NextResponse } from "next/server";
import {
  expirePastDeadlineNoShows,
  releaseAllExpiredPendingOrders,
} from "@/lib/expiry";
import { verifyCronAuth } from "@/lib/cronAuth";
import { handleError } from "@/lib/handleError";
import { logger } from "@/lib/logger";

async function run(req: NextRequest) {
  try {
    verifyCronAuth(req);

    const [expiredPending, expiredNoShows] = await Promise.all([
      releaseAllExpiredPendingOrders(),
      expirePastDeadlineNoShows(),
    ]);

    logger.info(
      { expiredPending, expiredNoShows },
      "cron.expire_orders",
    );

    return NextResponse.json({
      success: true,
      data: {
        status: "cleanup complete",
        expiredPending,
        expiredNoShows,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export const GET = run;
export const POST = run;
