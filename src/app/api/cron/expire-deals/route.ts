/**
 * GET / POST /api/cron/expire-deals
 * Vercel Cron invokes `GET` with `Authorization: Bearer <CRON_SECRET>`.
 * Marks past-expiry ACTIVE deals as EXPIRED and invalidates cached feeds.
 */

import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { verifyCronAuth } from "@/lib/cronAuth";
import { handleError } from "@/lib/handleError";
import { cacheInvalidate } from "@/lib/redis";
import { logger } from "@/lib/logger";

async function run(req: NextRequest) {
  try {
    verifyCronAuth(req);

    const result = await prisma.deal.updateMany({
      where: { status: "ACTIVE", expiresAt: { lt: new Date() } },
      data: { status: "EXPIRED" },
    });

    if (result.count > 0) {
      await cacheInvalidate.deals();
    }

    logger.info({ expired: result.count }, "cron.expire_deals");
    return NextResponse.json({
      success: true,
      data: { expired: result.count },
    });
  } catch (err) {
    return handleError(err);
  }
}

export const GET = run;
export const POST = run;
