import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { withLogger } from "@/lib/withLogger";
import { SignupSchema } from "@/schemas";
import { authService } from "@/services/auth.service";
import { withRetry } from "@/lib/db";

export const POST = withLogger(async (req: NextRequest) => {
  try {
    const body = SignupSchema.parse(await req.json());
    await withRetry(() => authService.signup(body));
    return NextResponse.json(
      { success: true, message: "Account created. Login to continue." },
      { status: 201 },
    );
  } catch (err) {
    return handleError(err);
  }
}, "auth.signup");
