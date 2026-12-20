/**
 * GET /api/pincode?pincode=273001
 * Resolves Indian 6-digit PIN code to district/state via India Post API
 * with a bounded 5s timeout so slow third-party responses don't tie up Vercel lambdas.
 */

import { NextResponse } from "next/server";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const pincode = searchParams.get("pincode");

  if (!pincode || !/^\d{6}$/.test(pincode)) {
    return NextResponse.json(
      { success: false, code: "VALIDATION_FAILED", error: "Invalid pincode" },
      { status: 400 },
    );
  }

  try {
    const res = await fetch(`https://api.postalpincode.in/pincode/${pincode}`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          code: "UPSTREAM_ERROR",
          error: "Pincode lookup unavailable",
        },
        { status: 502 },
      );
    }

    const data = await res.json();
    const postOffice = data?.[0]?.PostOffice?.[0];
    if (!postOffice) {
      return NextResponse.json(
        { success: false, code: "NOT_FOUND", error: "Pincode not found" },
        { status: 404 },
      );
    }

    // Preserve top-level `city`/`state` for existing RegisterAsSellerPage caller
    return NextResponse.json({
      success: true,
      city: postOffice.District,
      state: postOffice.State,
      data: {
        city: postOffice.District,
        state: postOffice.State,
      },
    });
  } catch {
    return NextResponse.json(
      {
        success: false,
        code: "UPSTREAM_TIMEOUT",
        error: "Failed to fetch pincode data",
      },
      { status: 504 },
    );
  }
}
