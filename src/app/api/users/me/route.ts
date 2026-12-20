/**
 * GET / PATCH / DELETE /api/users/me
 *
 * Security invariants:
 * - Soft-deleted accounts return 404 on GET.
 * - DELETE blocks if the user has active buyer OR seller orders, revokes all sessions,
 *   and clears all auth cookies in the response.
 */

import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { getUser } from "@/lib/get-user";
import { EditUserProfileSchema } from "@/schemas";
import { ERR } from "@/lib/errors";
import { userService } from "@/services/user.service";
import { clearAuthCookies } from "@/lib/cookies";

export async function GET(req: NextRequest) {
  try {
    const userData = await getUser(req);
    const user = await userService.getUserById(userData.userId);
    if (!user) throw ERR.NOT_FOUND("User");
    return NextResponse.json({ success: true, data: user });
  } catch (err) {
    return handleError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userData = await getUser(req);
    const body = EditUserProfileSchema.parse(await req.json());
    const user = await userService.updateUser(userData.userId, body);
    return NextResponse.json({ success: true, data: user });
  } catch (err) {
    return handleError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getUser(req);
    const active = await userService.getActiveOrders(user.userId);
    if (active) throw ERR.ACCOUNT_HAS_ACTIVE_ORDERS;

    await userService.deleteUser(user.userId);
    const res = NextResponse.json({
      success: true,
      data: null,
      message: "Account deleted.",
    });
    clearAuthCookies(res);
    return res;
  } catch (err) {
    return handleError(err);
  }
}
