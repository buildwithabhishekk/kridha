/**
 * GET /api/admin/auth/me
 * Returns the currently signed-in admin's identity (`id`, `name`, `role`) after
 * cryptographically verifying `kridha_admin`.
 */

import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { getAdmin } from "@/lib/getAdmin";
import { adminService } from "@/services/admin.service";

export async function GET(req: NextRequest) {
  try {
    const { adminId } = getAdmin(req);
    const admin = await adminService.getMe(adminId);
    return NextResponse.json({ success: true, data: { admin } });
  } catch (err) {
    return handleError(err);
  }
}
