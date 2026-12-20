/**
 * DELETE /api/upload/destroy
 * Deletes a Cloudinary asset ONLY after verifying the authenticated caller owns it.
 *
 * Ownership rules (prevents cross-user IDOR):
 * 1. Asset lives inside caller's signed folder `kridha/(products|profiles|stores)/<userId>/...`, OR
 * 2. Legacy asset (uploaded before user-scoped folders) matches caller's avatar,
 *    seller store images, or one of caller's own products, OR
 * 3. Caller has ADMIN role.
 */

import { NextRequest, NextResponse } from "next/server";
import { v2 as cloudinary } from "cloudinary";
import { Role } from "@prisma/client";
import { z } from "zod";
import { getUser } from "@/lib/get-user";
import { handleError } from "@/lib/handleError";
import { ERR } from "@/lib/errors";
import { prisma } from "@/lib/db";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const DestroySchema = z.object({
  publicId: z
    .string()
    .min(1)
    .max(256)
    .refine((id) => !id.includes(".."), "Invalid publicId"),
});

async function userOwnsAsset(userId: string, publicId: string): Promise<boolean> {
  // 1. Fast path: user-scoped upload folder
  const scopedPrefixes = [
    `kridha/products/${userId}/`,
    `kridha/profiles/${userId}/`,
    `kridha/stores/${userId}/`,
  ];
  if (scopedPrefixes.some((prefix) => publicId.startsWith(prefix))) {
    return true;
  }

  // 2. Fallback for legacy assets already stored in DB
  const [userRecord, sellerProfile, ownedProducts] = await Promise.all([
    prisma.user.findUnique({
      where: { id: userId },
      select: { profileImagePublicId: true },
    }),
    prisma.sellerProfile.findUnique({
      where: { userId },
      select: { storeImages: true },
    }),
    prisma.product.findMany({
      where: { sellerId: userId },
      select: { imageUrls: true },
    }),
  ]);

  if (userRecord?.profileImagePublicId === publicId) return true;

  if (Array.isArray(sellerProfile?.storeImages)) {
    const storeImgs = sellerProfile.storeImages as Array<{ publicId?: string }>;
    if (storeImgs.some((img) => img?.publicId === publicId)) return true;
  }

  // Legacy product images store URLs containing `/<publicId>`
  if (
    ownedProducts.some((p) =>
      p.imageUrls.some((url) => url.includes(`/${publicId}`)),
    )
  ) {
    return true;
  }

  return false;
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await getUser(req);
    const { publicId } = DestroySchema.parse(await req.json());

    if (!publicId.startsWith("kridha/")) {
      throw ERR.FORBIDDEN;
    }

    const isAdmin = user.roles.includes(Role.ADMIN);
    if (!isAdmin) {
      const owns = await userOwnsAsset(user.userId, publicId);
      if (!owns) throw ERR.FORBIDDEN;
    }

    const result = await cloudinary.uploader.destroy(publicId);
    return NextResponse.json({
      success: true,
      data: { result: result.result },
    });
  } catch (err) {
    return handleError(err);
  }
}
