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

