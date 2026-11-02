import { z } from "zod";

const adminEmail = z.email("Enter a valid email address.")
    .transform((value) => value.trim().toLowerCase());

/** Keep Admin login consistent with bcrypt's 72-byte input limit. */
const adminLoginPassword = z.string()
    .min(1, "Password is required.")
    .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        "Password must not exceed 72 UTF-8 bytes.",
    );

/** bcrypt accepts at most 72 UTF-8 bytes; validate before hashing to avoid truncation. */
const adminNewPassword = z.string()
    .min(12, "Password must contain at least 12 characters.")
    .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        "Password must not exceed 72 UTF-8 bytes.",
    );

export const adminLoginSchema = z.object({
    body: z.object({
        email: adminEmail,
        password: adminLoginPassword,
    }),
});

/**
 * Validates an authenticated Platform Admin changing their own password.
 * The strict body deliberately rejects userId, email, reset tokens and other
 * fields that could imply changing another account's credentials.
 */
export const adminChangePasswordSchema = z.object({
    body: z.object({
        currentPassword: adminLoginPassword,
        newPassword: adminNewPassword,
    }).strict(),
});

export type AdminLoginRequest = z.infer<typeof adminLoginSchema>;
export type AdminChangePasswordRequest = z.infer<typeof adminChangePasswordSchema>;

/**
 * Legacy validation contracts retained temporarily so stale imports are easier
 * to identify during cleanup. Do not register public password-reset routes;
 * Avasri's current Admin flow does not send email or use reset tokens.
 * Remove these exports once a repository-wide search confirms no consumers.
 */
/** @deprecated Email-based Admin password recovery is not part of the current flow. */
export const adminForgotPasswordSchema = z.object({
    body: z.object({ email: adminEmail }),
});

/** @deprecated Email-based Admin password recovery is not part of the current flow. */
export const adminResetPasswordSchema = z.object({
    body: z.object({
        token: z.string().min(32).max(128),
        newPassword: adminNewPassword,
    }),
});

/** @deprecated Email-based Admin password recovery is not part of the current flow. */
export type AdminForgotPasswordRequest = z.infer<typeof adminForgotPasswordSchema>;

/** @deprecated Email-based Admin password recovery is not part of the current flow. */
export type AdminResetPasswordRequest = z.infer<typeof adminResetPasswordSchema>;
