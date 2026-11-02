import UserModel from "../models/user.model.js";
import type { User } from "../models/user.model.js";

export const findAll = () => UserModel.find().select("-password").lean();

export const findById = (id: string) =>
    UserModel.findById(id).select("-password").lean();

/**
 * Fetch a user by ID including the password hash.
 * Use only in authentication/password-verification services; never return this
 * result directly from an API controller.
 */
export const findByIdWithPassword = (userId: string) =>
    UserModel.findById(userId).select("+password").lean();

export const findByEmail = (email: string) =>
    UserModel.findOne({ email: email.trim().toLowerCase() })
        .select("-password")
        .lean();

export const findByEmailWithPassword = (email: string) =>
    UserModel.findOne({ email: email.trim().toLowerCase() })
        .select("+password")
        .lean();

export const create = async (
    userData: Omit<User, "createdAt" | "updatedAt" | "platformRole" | "authTokenVersion">
        & Partial<Pick<User, "platformRole" | "authTokenVersion">>,
) => {
    const createdUser = await UserModel.create(userData);
    return createdUser.toObject();
};

export const updateById = (userId: string, updateData: Partial<User>) =>
    UserModel.findByIdAndUpdate(
        userId,
        updateData,
        { new: true, runValidators: true },
    ).select("-password").lean();

export const deleteById = (userId: string) =>
    UserModel.findByIdAndDelete(userId).select("-password").lean();

export const activateAccount = (userId: string) =>
    UserModel.findByIdAndUpdate(
        userId,
        { accountStatus: "active" },
        { new: true, runValidators: true },
    ).lean();

export const setAccountStatus = (
    userId: string,
    accountStatus: "pending" | "active" | "disabled",
) => UserModel.findByIdAndUpdate(
    userId,
    { accountStatus },
    { new: true, runValidators: true },
).lean();

/**
 * Persist a new password hash and increment authTokenVersion atomically.
 * Authentication middleware must compare the JWT's token version with the
 * stored value so previously issued sessions are rejected after this update.
 */
export const updatePasswordAndRevokeSessions = (userId: string, password: string) =>
    UserModel.findByIdAndUpdate(
        userId,
        {
            $set: { password },
            $inc: { authTokenVersion: 1 },
        },
        { new: true, runValidators: true },
    ).select("-password").lean();
