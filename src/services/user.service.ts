import bcrypt from "bcrypt";
import type { Types } from "mongoose";
import type { AccountStatus } from "../models/user.model.js";
import * as userRepository from "../repositories/user.repository.js";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";

type UserSafeSource = { _id: Types.ObjectId | string; name: string; email: string; accountStatus: AccountStatus; createdAt: Date; updatedAt: Date };

const toSafeUser = (user: UserSafeSource) => ({
    _id: String(user._id),
    name: user.name,
    email: user.email,
    accountStatus: user.accountStatus,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
});

/** Lists the selected property's members; an exact email search can locate an account to link. */
export const getUsers = async (propertyId: string, email?: string) => {
    if (email) {
        const user = await userRepository.findByEmail(email);
        return user ? [toSafeUser(user as unknown as UserSafeSource)] : [];
    }

    const memberships = (await membershipRepository.findMembershipsForProperty(propertyId)).filter((membership) => membership.status !== "revoked");
    const userIds = memberships.map((membership) => membership.userId.toString());
    const users = userIds.length ? await Promise.all(userIds.map((id) => userRepository.findById(id))) : [];
    return users.filter(Boolean).map((user) => toSafeUser(user as unknown as UserSafeSource));
};

export const getUserById = async (id: string, propertyId: string) => {
    const membership = await membershipRepository.findMembership(id, propertyId);
    if (!membership || membership.status === "revoked") throw new ApiError(httpStatus.NOT_FOUND, "User is not a member of this property.");
    const user = await userRepository.findById(id);
    if (!user) throw new ApiError(httpStatus.NOT_FOUND, `User with id '${id}' not found.`);
    return toSafeUser(user as unknown as UserSafeSource);
};

/** Public registration creates an identity only. It grants no role or property access. */
export const createUser = async (userData: { name: string; email: string; password: string }) => {
    const existingUser = await userRepository.findByEmail(userData.email);
    if (existingUser) throw new ApiError(httpStatus.CONFLICT, "Email already exists.");

    const password = await bcrypt.hash(userData.password, authConfig.PASSWORD_SALT_ROUNDS);
    const createdUser = await userRepository.create({
        ...userData,
        email: userData.email.trim().toLowerCase(),
        password,
        accountStatus: "pending",
    });
    return toSafeUser(createdUser as unknown as UserSafeSource);
};

/** Updates identity fields only; property roles and tenant links are never stored on User. */
export const updateUser = async (userId: string, propertyId: string, updateData: { name?: string; email?: string }) => {
    const membership = await membershipRepository.findMembership(userId, propertyId);
    if (!membership || membership.status !== "active") {
        throw new ApiError(httpStatus.NOT_FOUND, "User is not an active member of this property.");
    }

    const existingUser = await userRepository.findById(userId);
    if (!existingUser) throw new ApiError(httpStatus.NOT_FOUND, "User not found.");

    if (updateData.email && updateData.email !== existingUser.email) {
        const userWithEmail = await userRepository.findByEmail(updateData.email);
        if (userWithEmail && userWithEmail._id.toString() !== userId) {
            throw new ApiError(httpStatus.CONFLICT, "Email already exists.");
        }
    }

    const updatedUser = await userRepository.updateById(userId, {
        ...(updateData.name ? { name: updateData.name } : {}),
        ...(updateData.email ? { email: updateData.email.trim().toLowerCase() } : {}),
    });
    if (!updatedUser) throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    return toSafeUser(updatedUser as unknown as UserSafeSource);
};

/** Account deletion is denied while any property membership exists. */
export const deleteUser = async (userId: string, requesterId: string) => {
    if (userId === requesterId) throw new ApiError(httpStatus.BAD_REQUEST, "You cannot delete your own account from property management.");
    const memberships = await membershipRepository.findMembershipsForUser(userId);
    if (memberships.length) {
        throw new ApiError(httpStatus.CONFLICT, "This account still has active or pending property memberships. Revoke those memberships first.");
    }
    // Remove only historical revoked memberships before deleting the identity.
    await membershipRepository.deleteMembershipsForUser(userId);
    const deletedUser = await userRepository.deleteById(userId);
    if (!deletedUser) throw new ApiError(httpStatus.NOT_FOUND, "User not found.");
    return toSafeUser(deletedUser as unknown as UserSafeSource);
};
