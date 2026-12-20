import { sellerRepo } from "@/repo/seller.repo";
import { EditSellerProfileInput } from "@/schemas";

export const sellerService = {
  async getSellerProfile(userId: string) {
    return sellerRepo.getSellerProfile(userId);
  },

  async findSeller(userId: string) {
    return sellerRepo.findSellerProfile(userId);
  },

  async checkConflict(userId: string, newStoreName: string, newStreet: string) {
    return sellerRepo.checkConflict(userId, newStoreName, newStreet);
  },

  async checkValidChange(userId: string) {
    return sellerRepo.checkValidEdit(userId);
  },

  async updateSellerCriticalDetails(
    userId: string,
    body: EditSellerProfileInput,
  ) {
    return sellerRepo.updateKycOrBank(userId, body);
  },

  async updateSellerProfile(userId: string, body: EditSellerProfileInput) {
    return sellerRepo.updateSeller(userId, body);
  },

  async getSellerStoreImages(userId: string) {
    return sellerRepo.findSellerStoreImages(userId);
  },
};
