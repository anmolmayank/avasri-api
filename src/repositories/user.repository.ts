import UserModel from "../models/user.model.js";
import type { User } from "../models/user.model.js";

export const findAll = () => UserModel.find().select("-password").lean();
export const findById = (id: string) => UserModel.findById(id).select("-password").lean();
export const findByEmail = (email: string) => UserModel.findOne({ email: email.trim().toLowerCase() }).select("-password").lean();
export const findByEmailWithPassword = (email: string) =>
    UserModel.findOne({ email: email.trim().toLowerCase() }).select("+password").lean();
export const create = async (userData: Omit<User, "createdAt" | "updatedAt">) => {
    const createdUser = await UserModel.create(userData);
    return createdUser.toObject();
};
export const updateById = (userId: string, updateData: Partial<User>) =>
    UserModel.findByIdAndUpdate(userId, updateData, { new: true, runValidators: true }).select("-password").lean();
export const deleteById = (userId: string) => UserModel.findByIdAndDelete(userId).select("-password").lean();
export const activateAccount = (userId: string) => UserModel.findByIdAndUpdate(userId, { accountStatus: "active" }, { new: true, runValidators: true }).lean();
export const setAccountStatus = (userId: string, accountStatus: "pending" | "active" | "disabled") =>
    UserModel.findByIdAndUpdate(userId, { accountStatus }, { new: true, runValidators: true }).lean();
