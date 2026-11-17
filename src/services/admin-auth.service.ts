import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import * as userRepository from "../repositories/user.repository.js";
import { generateAccessToken } from "../utils/jwt.js";
import ApiError from "../utils/ApiError.js";

const ADMIN_CREDENTIALS_ERROR =
  "Invalid email or password, or Admin access is not assigned.";

const CURRENT_PASSWORD_ERROR = "The current password is incorrect.";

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

/**
 * Lazily created, process-local bcrypt fallback used when an account or its
 * stored password hash is missing. Its random plaintext is never persisted.
 *
 * The Promise is cached so the fallback hash is generated only once per API
 * process. It uses the same bcrypt work factor as real account passwords.
 */
let dummyBcryptHashPromise: Promise<string> | undefined;

/**
 * Return the process-local fallback hash, creating it on first use.
 * If bcrypt hashing fails, clear the cached Promise so a later request can retry.
 */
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
 * Perform a bcrypt comparison for both real and missing password hashes.
 * A missing hash is compared against the random fallback and always returns
 * false, preserving a generic authentication failure for missing credentials.
 */
async function verifyPassword(
  plainTextPassword: string,
  storedHash: string | null | undefined,
): Promise<boolean> {
  const hasStoredHash = typeof storedHash === "string" && storedHash.length > 0;

  const hashToCompare = hasStoredHash ? storedHash : await getDummyBcryptHash();

  const passwordMatches = await bcrypt.compare(
    plainTextPassword,
    hashToCompare,
  );

  return hasStoredHash && passwordMatches;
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
  const passwordMatches = await verifyPassword(
    credentials.password,
    user?.password,
  );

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
    user?.accountStatus !== "active" ||
    user?.platformRole !== "platform_admin"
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

  // Verify the existing credential before allowing any password change.
  const existingPasswordHash = user.password;
  const currentPasswordMatches = await verifyPassword(
    input.currentPassword,
    existingPasswordHash,
  );

  if (!existingPasswordHash || !currentPasswordMatches) {
    throw new ApiError(httpStatus.BAD_REQUEST, CURRENT_PASSWORD_ERROR);
  }

  // Reject password reuse by comparing against the verified stored hash.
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
