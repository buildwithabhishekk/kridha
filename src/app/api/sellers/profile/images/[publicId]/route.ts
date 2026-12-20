/**
 * DELETE /api/sellers/profile/images/[publicId]
 * Removes an owned store image from `SellerProfile.storeImages` and deletes it from Cloudinary.
 * Allows deleting down to 0 store images (does not enforce AddStoreImagesSchema.min(1)).
 */

import { NextRequest, NextResponse } from "next/server";
import { handleError } from "@/lib/handleError";
import { requireRole } from "@/lib/get-user";
import { prisma } from "@/lib/db";
import { ERR } from "@/lib/errors";
import { Role, Prisma } from "@prisma/client";
import { v2 as cloudinary } from "cloudinary";
import { cacheInvalidate } from "@/lib/redis";
import { logger } from "@/lib/logger";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

interface StoreImage {
  url: string;
  publicId: string;
}
type ImageParams = { params: Promise<{ publicId: string }> };

export async function DELETE(req: NextRequest, { params }: ImageParams) {
  try {
    const user = await requireRole(req, Role.SELLER);
    const { publicId: encoded } = await params;
    const publicId = decodeURIComponent(encoded);

    let deletedFromProfile = false;

    await prisma.$transaction(async (tx) => {
      const profile = await tx.sellerProfile.findUnique({
        where: { userId: user.userId },
        select: { storeImages: true },
      });

      if (!profile) throw ERR.NOT_FOUND("SellerProfile");

      const current: StoreImage[] = Array.isArray(profile.storeImages)
        ? (profile.storeImages as unknown as StoreImage[])
        : [];

      const exists = current.some((img) => img.publicId === publicId);
      if (!exists) return;

      const filtered = current.filter((img) => img.publicId !== publicId);
      deletedFromProfile = true;

      await tx.sellerProfile.update({
        where: { userId: user.userId },
        data: {
          storeImages: filtered as unknown as Prisma.InputJsonValue,
        },
      });
    });

    if (deletedFromProfile) {
      await cacheInvalidate.seller(user.userId);
      try {
        await cloudinary.uploader.destroy(publicId);
      } catch (err) {
        logger.warn({ err, publicId }, "Cloudinary store image destroy failed");
      }
    }

    return NextResponse.json({ success: true, message: "Image removed." });
  } catch (err) {
    return handleError(err);
  }
}
