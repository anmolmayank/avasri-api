import bcrypt from "bcrypt";
import type { Types } from "mongoose";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import * as userRepository from "../repositories/user.repository.js";
import { generateAccessToken } from "../utils/jwt.js";
import ApiError from "../utils/ApiError.js";

const ADMIN_CREDENTIALS_ERROR =
    "Invalid email or password, or Admin access is not assigned.";

const CURRENT_PASSWORD_ERROR = "The current password is incorrect.";

// Used for unknown/missing hashes so login still performs a bcrypt comparison.
const DUMMY_BCRYPT_HASH =
    "$2b$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy";

interface AdminCredentials {
    readonly email: string;
    readonly password: string;
}

interface AdminPasswordChangeInput {
    readonly currentPassword: string;
    readonly newPassword: string;
}

interface AdminIdentitySource {
    readonly _id: Types.ObjectId | string;
    readonly name: string;
    readonly email: string;
    readonly accountStatus: "pending" | "active" | "disabled";
    readonly platformRole: "platform_admin" | null;
    readonly authTokenVersion?: number;
}

const toAdminIdentity = (user: AdminIdentitySource) => ({
    _id: String(user._id),
    name: user.name,
    email: user.email,
    accountStatus: user.accountStatus,
    platformRole: user.platformRole,
});

/**
 * Authenticate only accounts explicitly provisioned with the global
 * platform_admin role. Owner and Tenant property memberships are not Admin.
 */
export async function loginAdmin(credentials: AdminCredentials) {
    const user = await userRepository.findByEmailWithPassword(credentials.email);
    const passwordHash = user?.password ?? DUMMY_BCRYPT_HASH;
    const passwordMatches = await bcrypt.compare(credentials.password, passwordHash);

    if (
        !user ||
        !passwordMatches ||
        user.accountStatus !== "active" ||
        user.platformRole !== "platform_admin"
    ) {
        // Keep response text/status identical for unknown, disabled and non-Admin accounts.
        throw new ApiError(httpStatus.UNAUTHORIZED, ADMIN_CREDENTIALS_ERROR);
    }

    const safeUser = toAdminIdentity(user as unknown as AdminIdentitySource);

    return {
        user: safeUser,
        accessToken: generateAccessToken(
            String(user._id),
            user.authTokenVersion ?? 0,
        ),
    };
}

/** Return the current account only when it remains an active Platform Admin. */
export async function getAdminIdentity(userId: string) {
    const user = await userRepository.findById(userId);

    if (
        !user ||
        user.accountStatus !== "active" ||
        user.platformRole !== "platform_admin"
    ) {
        throw new ApiError(
            httpStatus.FORBIDDEN,
            "Platform administrator access is required.",
        );
    }

    return toAdminIdentity(user as unknown as AdminIdentitySource);
}

/**
 * Change only the password belonging to the authenticated Platform Admin.
 * The caller's ID must come from the verified JWT in the controller, never
 * from a user-supplied body field. The repository increments authTokenVersion
 * with the password update to revoke all previously issued sessions.
 */
export async function changeOwnAdminPassword(
    userId: string,
    input: AdminPasswordChangeInput,
): Promise<{ readonly passwordUpdated: true; readonly sessionsRevoked: true }> {
    const user = await userRepository.findByIdWithPassword(userId);

    if (!user) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Platform Admin account was not found.",
        );
    }

    if (
        user.accountStatus !== "active" ||
        user.platformRole !== "platform_admin"
    ) {
        throw new ApiError(
            httpStatus.FORBIDDEN,
            "Platform administrator access is required.",
        );
    }

    const existingPasswordHash = user.password ?? DUMMY_BCRYPT_HASH;

    // The current password must be proven before the account can be changed.
    const currentPasswordMatches = await bcrypt.compare(
        input.currentPassword,
        existingPasswordHash,
    );

    if (!currentPasswordMatches) {
        throw new ApiError(httpStatus.BAD_REQUEST, CURRENT_PASSWORD_ERROR);
    }

    // Disallow reusing the same password, even if it was entered successfully above.
    const newPasswordMatchesExisting = await bcrypt.compare(
        input.newPassword,
        existingPasswordHash,
    );

    if (newPasswordMatchesExisting) {
        throw new ApiError(
            httpStatus.BAD_REQUEST,
            "The new password must be different from the current password.",
        );
    }

    const newPasswordHash = await bcrypt.hash(
        input.newPassword,
        authConfig.PASSWORD_SALT_ROUNDS,
    );

    // The repository increments authTokenVersion in the same database update.
    const updatedUser = await userRepository.updatePasswordAndRevokeSessions(
        userId,
        newPasswordHash,
    );

    if (!updatedUser) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Platform Admin account was not found.",
        );
    }

    return { passwordUpdated: true, sessionsRevoked: true };
}
