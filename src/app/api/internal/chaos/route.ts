/**
 * Protected chaos/fault-injection control plane for IMS synthetic drills.
 *
 * Security:
 * - Requires `Authorization: Bearer <INTERNAL_CHAOS_TOKEN>` (constant-time check).
 * - Requires master kill switch `CHAOS_ENABLED="true"` (otherwise returns 403).
 */

import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { verifyBearerToken } from "@/lib/internalAuth";
import {
  ChaosServiceSchema,
  SetChaosRuleSchema,
  clearChaosRule,
  getAllChaosRules,
  isChaosEnabled,
  setChaosRule,
} from "@/lib/chaos";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function guardChaosRequest(req: NextRequest): NextResponse | null {
  if (!verifyBearerToken(req, process.env.INTERNAL_CHAOS_TOKEN)) {
    return NextResponse.json(
      { success: false, code: "UNAUTHENTICATED", message: "Unauthorized" },
      { status: 401, headers: NO_STORE },
    );
  }
  if (!isChaosEnabled()) {
    return NextResponse.json(
      {
        success: false,
        code: "CHAOS_DISABLED",
        message: "Chaos injection is disabled.",
      },
      { status: 403, headers: NO_STORE },
    );
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = guardChaosRequest(req);
  if (denied) return denied;

  const activeRules = await getAllChaosRules();
  return NextResponse.json(
    { enabled: true, activeRules },
    { status: 200, headers: NO_STORE },
  );
}

export async function POST(req: NextRequest) {
  const denied = guardChaosRequest(req);
  if (denied) return denied;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { success: false, code: "INVALID_JSON", message: "Invalid JSON body." },
      { status: 400, headers: NO_STORE },
    );
  }

  try {
    const validated = SetChaosRuleSchema.parse(body);
    const rule = await setChaosRule(validated);
    logger.warn(
      {
        event: "chaos.rule_set",
        service: rule.service,
        mode: rule.mode,
        scope: rule.scope,
        expiresAt: rule.expiresAt,
      },
      "Chaos rule activated",
    );
    return NextResponse.json(
      { ok: true, rule },
      { status: 200, headers: NO_STORE },
    );
  } catch (err) {
    if (err instanceof ZodError) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_FAILED",
          message: "Invalid chaos rule payload.",
          meta: err.issues,
        },
        { status: 422, headers: NO_STORE },
      );
    }
    logger.error({ err }, "Failed to set chaos rule");
    return NextResponse.json(
      {
        success: false,
        code: "INTERNAL_ERROR",
        message: "Failed to persist chaos rule.",
      },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function DELETE(req: NextRequest) {
  const denied = guardChaosRequest(req);
  if (denied) return denied;

  const serviceParam = req.nextUrl.searchParams.get("service");
  if (serviceParam !== null) {
    const parsed = ChaosServiceSchema.safeParse(serviceParam);
    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          code: "VALIDATION_FAILED",
          message: "service must be one of: db, redis, payments, api",
        },
        { status: 422, headers: NO_STORE },
      );
    }
    await clearChaosRule(parsed.data);
    logger.info(
      { event: "chaos.rule_cleared", service: parsed.data },
      "Chaos rule cleared",
    );
    return NextResponse.json(
      { ok: true, cleared: parsed.data },
      { status: 200, headers: NO_STORE },
    );
  }

  await clearChaosRule();
  logger.info({ event: "chaos.rules_cleared_all" }, "All chaos rules cleared");
  return NextResponse.json(
    { ok: true, cleared: "all" },
    { status: 200, headers: NO_STORE },
  );
}
