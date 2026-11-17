import bcrypt from "bcrypt";
import mongoose from "mongoose";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import UserModel from "../models/user.model.js";
import OwnerOnboardingModel from "../models/owner-onboarding.model.js";
import OwnerActivationInvitationModel from "../models/owner-activation-invitation.model.js";
import PropertyMembershipModel from "../models/property-membership.model.js";
import ApiError from "../utils/ApiError.js";

const MAX_ACTIVATION_ATTEMPTS = 5;
const INVALID_ACTIVATION_MESSAGE =
    "The activation details are invalid, expired, or no longer available. Contact your administrator for a new credential.";

// Keep bcrypt work similar when an email is unknown or is not an invited Owner.
const DUMMY_BCRYPT_HASH =
    "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

interface OwnerActivationInput {
    readonly email: string;
    readonly temporaryPassword: string;
    readonly newPassword: string;
}

interface ActivationResult {
    readonly activated: true;
    readonly signInRequired: true;
}

const invalidActivation = (): ApiError =>
    new ApiError(httpStatus.BAD_REQUEST, INVALID_ACTIVATION_MESSAGE);

/**
 * Activate a Platform-Admin-invited Owner with the one-time temporary password.
 * No JWT is issued: the user signs in through the existing /auth/login endpoint.
 * Account, onboarding, membership and invitation changes commit atomically.
 */
export async function activateOwnerAccount(
    input: OwnerActivationInput,
): Promise<ActivationResult> {
    const email = input.email.trim().toLowerCase();
    const now = new Date();

    const user = await UserModel.findOne({ email }).select("+password");
    const isPendingNonAdminOwner = Boolean(
        user && user.accountStatus === "pending" && user.platformRole === null,
    );

    const invitation = isPendingNonAdminOwner
        ? await OwnerActivationInvitationModel.findOne({
            userId: user!._id,
            consumedAt: null,
        })
        : null;

    const invitationIsUsable = Boolean(
        invitation &&
        invitation.expiresAt.getTime() > now.getTime() &&
        invitation.failedAttempts < MAX_ACTIVATION_ATTEMPTS,
    );

    const passwordHash = isPendingNonAdminOwner ? user!.password : DUMMY_BCRYPT_HASH;
    const temporaryPasswordMatches = await bcrypt.compare(
        input.temporaryPassword,
        passwordHash,
    );

    if (!isPendingNonAdminOwner || !invitationIsUsable || !temporaryPasswordMatches) {
        // Count only wrong passwords for invitations that are currently usable.
        // Conditional update prevents concurrent requests exceeding the attempt cap.
        if (isPendingNonAdminOwner && invitationIsUsable && !temporaryPasswordMatches) {
            await OwnerActivationInvitationModel.findOneAndUpdate(
                {
                    _id: invitation!._id,
                    userId: user!._id,
                    consumedAt: null,
                    expiresAt: { $gt: now },
                    failedAttempts: { $lt: MAX_ACTIVATION_ATTEMPTS },
                },
                { $inc: { failedAttempts: 1 } },
                { new: true, runValidators: true },
            );
        }
        throw invalidActivation();
    }

    if (input.newPassword === input.temporaryPassword) {
        throw new ApiError(
            httpStatus.BAD_REQUEST,
            "Your permanent password must be different from the temporary password.",
        );
    }

    // Hash before the retryable transaction so a transaction retry does not re-hash.
    const newPasswordHash = await bcrypt.hash(
        input.newPassword,
        authConfig.PASSWORD_SALT_ROUNDS,
    );

    const session = await mongoose.startSession();
    try {
        const result = await session.withTransaction(async (): Promise<ActivationResult> => {
            const transactionNow = new Date();
            // Re-read inside the transaction: an Admin may have reissued the credential
            // between the first check and this commit attempt.
            const currentUser = await UserModel.findOne({
                _id: user!._id,
                email,
                accountStatus: "pending",
                platformRole: null,
            }).select("+password").session(session);

            if (!currentUser?.password) throw invalidActivation();

            const currentInvitation = await OwnerActivationInvitationModel.findOne({
                _id: invitation!._id,
                userId: currentUser._id,
                consumedAt: null,
                expiresAt: { $gt: transactionNow },
                failedAttempts: { $lt: MAX_ACTIVATION_ATTEMPTS },
            }).session(session);

            if (!currentInvitation) throw invalidActivation();

            const currentTemporaryPasswordMatches = await bcrypt.compare(
                input.temporaryPassword,
                currentUser.password,
            );
            if (!currentTemporaryPasswordMatches) throw invalidActivation();

            const onboarding = await OwnerOnboardingModel.findOne({
                userId: currentUser._id,
                status: "pending_activation",
            }).session(session);

            if (!onboarding) throw invalidActivation();

            const userUpdate = await UserModel.updateOne(
                {
                    _id: currentUser._id,
                    accountStatus: "pending",
                    platformRole: null,
                },
                {
                    $set: {
                        password: newPasswordHash,
                        accountStatus: "active",
                    },
                    $inc: { authTokenVersion: 1 },
                },
                { session, runValidators: true },
            );
            if (userUpdate.modifiedCount !== 1) throw invalidActivation();

            const onboardingUpdate = await OwnerOnboardingModel.updateOne(
                {
                    _id: onboarding._id,
                    userId: currentUser._id,
                    status: "pending_activation",
                },
                { $set: { status: "active", activatedAt: transactionNow } },
                { session, runValidators: true },
            );
            if (onboardingUpdate.modifiedCount !== 1) throw invalidActivation();

            // Owner-only onboarding can have no memberships yet. Otherwise activate
            // only the pending Owner memberships linked to this onboarding record.
            if (onboarding.membershipIds.length > 0) {
                await PropertyMembershipModel.updateMany(
                    {
                        _id: { $in: onboarding.membershipIds },
                        userId: currentUser._id,
                        role: "owner",
                        status: "pending",
                    },
                    { $set: { status: "active" } },
                    { session, runValidators: true },
                );
            }

            const invitationUpdate = await OwnerActivationInvitationModel.updateOne(
                {
                    _id: currentInvitation._id,
                    userId: currentUser._id,
                    consumedAt: null,
                    expiresAt: { $gt: transactionNow },
                    failedAttempts: { $lt: MAX_ACTIVATION_ATTEMPTS },
                },
                { $set: { consumedAt: transactionNow } },
                { session, runValidators: true },
            );
            if (invitationUpdate.modifiedCount !== 1) throw invalidActivation();

            return { activated: true, signInRequired: true };
        });

        if (!result) throw invalidActivation();
        return result;
    } finally {
        await session.endSession();
    }
}
