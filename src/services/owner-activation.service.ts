import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import UserModel from "../models/user.model.js";
import OwnerOnboardingModel from "../models/owner-onboarding.model.js";
import OwnerActivationInvitationModel from "../models/owner-activation-invitation.model.js";
import PropertyMembershipModel from "../models/property-membership.model.js";
import ApiError from "../utils/ApiError.js";
import { recordActivity } from "./activity-log.service.js";

const MAX_ACTIVATION_ATTEMPTS = 5;
const INVALID_ACTIVATION_MESSAGE =
    "The activation details are invalid, expired, or no longer available. Contact your administrator for a new credential.";

interface OwnerActivationInput {
    readonly email: string;
    readonly temporaryPassword: string;
    readonly newPassword: string;
}

interface ActivationResult {
    readonly activated: true;
    readonly signInRequired: true;
}

/**
 * A process-local fallback hash for requests where the account or its stored
 * password hash is missing. The random plaintext is never persisted.
 *
 * Cache the Promise so bcrypt work is performed only once per API process.
 * Use the same work factor as real passwords to keep the comparison cost
 * consistent. Clear the cache on failure so a later request can retry.
 */
let dummyBcryptHashPromise: Promise<string> | undefined;

function getDummyBcryptHash(): Promise<string> {
    if (!dummyBcryptHashPromise) {
        const randomPlaintext = randomBytes(32).toString("hex");

        dummyBcryptHashPromise = bcrypt
            .hash(randomPlaintext, authConfig.PASSWORD_SALT_ROUNDS)
            .catch((error: unknown) => {
                dummyBcryptHashPromise = undefined;
                throw error;
            });
    }

    return dummyBcryptHashPromise;
}

/**
 * Always perform a bcrypt comparison. When no valid stored hash is available,
 * compare against a random process-local hash and force the result to false.
 * This avoids a hardcoded fallback hash and reduces timing differences for
 * unknown accounts or accounts without a stored password hash.
 */
async function verifyPassword(
    plainTextPassword: string,
    storedHash: string | null | undefined,
): Promise<boolean> {
    const hasStoredHash =
        typeof storedHash === "string" && storedHash.length > 0;

    const hashToCompare = hasStoredHash
        ? storedHash
        : await getDummyBcryptHash();

    const passwordMatches = await bcrypt.compare(
        plainTextPassword,
        hashToCompare,
    );

    return hasStoredHash && passwordMatches;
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

    // Narrow the lookup result once. A null value means this is not an
    // eligible pending Owner account and prevents unsafe non-null assertions.
    const pendingOwner =
        user?.accountStatus === "pending" && user?.platformRole === null
            ? user
            : null;

    const invitation = pendingOwner
        ? await OwnerActivationInvitationModel.findOne({
            userId: pendingOwner._id,
            consumedAt: null,
        })
        : null;

    // Optional chaining keeps the no-invitation case false without a separate
    // truthiness guard. A missing expiry is treated as unusable.
    const invitationExpiry = invitation?.expiresAt.getTime() ?? 0;
    const invitationFailedAttempts =
        invitation?.failedAttempts ?? MAX_ACTIVATION_ATTEMPTS;
    const invitationIsUsable =
        invitationExpiry > now.getTime() &&
        invitationFailedAttempts < MAX_ACTIVATION_ATTEMPTS;

    // Unknown, non-pending and password-less accounts use the runtime fallback.
    const temporaryPasswordMatches = await verifyPassword(
        input.temporaryPassword,
        pendingOwner?.password,
    );

    if (
        !pendingOwner ||
        !invitation ||
        !invitationIsUsable ||
        !temporaryPasswordMatches
    ) {
        // Count only wrong passwords for invitations that are currently usable.
        // The conditional update prevents concurrent requests from exceeding the cap.
        if (
            pendingOwner &&
            invitation &&
            invitationIsUsable &&
            !temporaryPasswordMatches
        ) {
            await OwnerActivationInvitationModel.findOneAndUpdate(
                {
                    _id: invitation._id,
                    userId: pendingOwner._id,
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

    // Capture stable identifiers before entering the retryable transaction.
    const userId = pendingOwner._id;
    const invitationId = invitation._id;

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
        const result = await session.withTransaction(
            async (): Promise<ActivationResult> => {
                const transactionNow = new Date();

                // Re-read inside the transaction in case an Admin reissued the
                // temporary credential after the initial validation.
                const currentUser = await UserModel.findOne({
                    _id: userId,
                    email,
                    accountStatus: "pending",
                    platformRole: null,
                })
                    .select("+password")
                    .session(session);

                if (!currentUser?.password) {
                    throw invalidActivation();
                }

                const currentInvitation = await OwnerActivationInvitationModel.findOne({
                    _id: invitationId,
                    userId: currentUser._id,
                    consumedAt: null,
                    expiresAt: { $gt: transactionNow },
                    failedAttempts: { $lt: MAX_ACTIVATION_ATTEMPTS },
                }).session(session);

                if (!currentInvitation) {
                    throw invalidActivation();
                }

                const currentTemporaryPasswordMatches = await bcrypt.compare(
                    input.temporaryPassword,
                    currentUser.password,
                );

                if (!currentTemporaryPasswordMatches) {
                    throw invalidActivation();
                }

                const onboarding = await OwnerOnboardingModel.findOne({
                    userId: currentUser._id,
                    status: "pending_activation",
                }).session(session);

                if (!onboarding) {
                    throw invalidActivation();
                }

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

                if (userUpdate.modifiedCount !== 1) {
                    throw invalidActivation();
                }

                const onboardingUpdate = await OwnerOnboardingModel.updateOne(
                    {
                        _id: onboarding._id,
                        userId: currentUser._id,
                        status: "pending_activation",
                    },
                    {
                        $set: {
                            status: "active",
                            activatedAt: transactionNow,
                        },
                    },
                    { session, runValidators: true },
                );

                if (onboardingUpdate.modifiedCount !== 1) {
                    throw invalidActivation();
                }

                // Owner-only onboarding may have no memberships yet. When
                // memberships exist, activate only this Owner's pending links.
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

                if (invitationUpdate.modifiedCount !== 1) {
                    throw invalidActivation();
                }

                return { activated: true, signInRequired: true };
            },
        );

        if (!result) {
            throw invalidActivation();
        }

        // The actor is the invited Owner; credentials are never included in audit data.
        await recordActivity({
            actor_id: userId.toString(),
            actor_role: "owner",
            action: "OWNER_ACCOUNT_ACTIVATED",
            description: "Activated their Owner account.",
            target_type: "user",
            target_id: userId.toString(),
        });

        return result;
    } finally {
        await session.endSession();
    }
}
