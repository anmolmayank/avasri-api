import { z } from "zod";

const activationEmailSchema = z.string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address."));

/** bcrypt only uses the first 72 UTF-8 bytes; reject longer passwords explicitly. */
const permanentPasswordSchema = z.string()
    .min(12, "Your password must contain at least 12 characters.")
    .refine(
        (value) => Buffer.byteLength(value, "utf8") <= 72,
        "Your password must not exceed 72 UTF-8 bytes.",
    );

/** Temporary credentials are opaque; do not trim or transform them. */
export const ownerActivationSchema = z.object({
    body: z.object({
        email: activationEmailSchema,
        temporaryPassword: z.string()
            .min(1, "The temporary password is required.")
            .max(128, "The temporary password is invalid."),
        newPassword: permanentPasswordSchema,
    }).strict(),
});

export type OwnerActivationInput = z.infer<typeof ownerActivationSchema>["body"];
