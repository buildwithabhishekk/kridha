import { userRepo } from "@/repo/user.repo";
import { EditUserAvatarInput, EditUserProfileInput } from "@/schemas";

export const userService = {
  async getUserById(userId: string) {
    return userRepo.findUser(userId);
  },

  async updateUser(userId: string, body: EditUserProfileInput) {
    return userRepo.updateUserProfile(userId, body);
  },

  async getActiveOrders(userId: string) {
    return userRepo.findActiveOrder(userId);
  },

  async deleteUser(userId: string) {
    await userRepo.softDeleteUser(userId);
  },

  async getAvatar(userId: string) {
    return userRepo.findUserAvatar(userId);
  },

  async updateAvatar(userId: string, avatar: EditUserAvatarInput) {
    return userRepo.updateUserAvatar(userId, avatar);
  },

  async deleteAvatar(userId: string) {
    await userRepo.deleteAvatar(userId);
  },
};
