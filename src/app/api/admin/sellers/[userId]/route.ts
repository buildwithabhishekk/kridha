/**
 * GET / PATCH /api/admin/sellers/[userId]
 * - GET: returns seller detail; unmasked bank/PAN fields exposed ONLY to `SUPER_ADMIN`.
 * - PATCH: verifies, rejects (`REVIEWER` | `SUPER_ADMIN`), or suspends (`SUPER_ADMIN`).
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { handleError } from "@/lib/handleError";
import { getAdmin, requireSuperAdmin } from "@/lib/getAdmin";
import { adminService } from "@/services/admin.service";

// Next.js App Router async route params for `[userId]`.
type Params = { params: Promise<{ userId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  try {
    const admin = getAdmin(req);
    const { userId } = await params;
    const seller = await adminService.getSellerDetail(userId, admin.role);
    return NextResponse.json({ success: true, data: { seller } });
  } catch (err) {
    return handleError(err);
  }
}

const PatchSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("VERIFY"),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("REJECT"),
    note: z.string().max(500).optional(),
  }),
  z.object({
    action: z.literal("SUSPEND"),
    note: z.string().min(10).max(500),
  }),
]);

export async function PATCH(req: NextRequest, { params }: Params) {
  try {
    const { userId } = await params;
    const body = PatchSchema.parse(await req.json());

    if (body.action === "VERIFY") {
      const admin = getAdmin(req);
      const result = await adminService.verifySeller(admin.adminId, userId, {
        note: body.note,
      });
      return NextResponse.json({ success: true, data: result });
    }

    if (body.action === "REJECT") {
      const admin = getAdmin(req);
      const result = await adminService.rejectSeller(admin.adminId, userId, {
        note: body.note,
      });
      return NextResponse.json({ success: true, data: result });
    }

    const admin = requireSuperAdmin(req);
    const result = await adminService.suspendSeller(
      admin.adminId,
      userId,
      body.note,
    );
    return NextResponse.json({ success: true, data: result });
  } catch (err) {
    return handleError(err);
  }
}
