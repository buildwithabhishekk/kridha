import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { tokenService } from "@/services/token.service";
import { setAuthCookies } from "@/lib/cookies";
import { ERR } from "@/lib/errors";

export const POST = withLogger(async (req: NextRequest) => {
  try {
    const raw = req.cookies.get("kridha_refresh")?.value;
    if (!raw) throw ERR.REFRESH_TOKEN_INVALID;
    const ip =
      req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
      req.headers.get("x-real-ip") ??
      "unknown";
    const { lang, accessToken, refreshToken } = await tokenService.rotateTokens(
      raw,
      ip,
    );
    const res = NextResponse.json({ success: true });
    setAuthCookies(res, { accessToken, refreshToken }, lang);
    return res;
  } catch (err) {
    return handleError(err);
  }
}, "auth.refresh");
