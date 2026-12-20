/**
 * POST /api/upload/sign
 * Returns signed Cloudinary upload parameters scoped to the authenticated user's
 * namespace (`kridha/<folder>/<userId>`) so ownership can be verified on delete
 * even before a DB record (e.g., draft product image) is persisted.
 */

import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const ALLOWED_FOLDERS = ["products", "profiles", "stores"] as const;

export async function POST(req: NextRequest) {
  try {
    const user = await getUser(req);
    const { folder = "products" } = await req.json().catch(() => ({}));
    const safeFolder = (ALLOWED_FOLDERS as readonly string[]).includes(folder)
      ? folder
      : "products";

    const timestamp = Math.round(Date.now() / 1000);
    const scopedFolder = `kridha/${safeFolder}/${user.userId}`;
    const params = { timestamp, folder: scopedFolder };

    const signature = cloudinary.utils.api_sign_request(
      params,
      process.env.CLOUDINARY_API_SECRET!,
    );

    return NextResponse.json({
      success: true,
      data: {
        signature,
        timestamp,
        cloudName: process.env.CLOUDINARY_CLOUD_NAME,
        apiKey: process.env.CLOUDINARY_API_KEY,
        folder: scopedFolder,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}
