import { z } from "zod";
import { objectIdSchema } from "./common.validation.js";

const createUserBodySchema = z.object({
    name: z.string().trim().min(2, "Name must be at least 2 characters.").max(100),
    email: z.email("Invalid email address.").transform((email) => email.trim().toLowerCase()),
    password: z.string().min(8, "Password must be at least 8 characters.").max(100),
});

/** A User is an identity only. Roles and tenant links are never editable on Users. */
const updateUserBodySchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.email("Invalid email address.").transform((email) => email.trim().toLowerCase()).optional(),
});

export const createUserSchema = z.object({ body: createUserBodySchema });
export const updateUserSchema = z.object({
    params: z.object({ id: objectIdSchema }),
    body: updateUserBodySchema.refine((body) => Object.keys(body).length > 0, {
        message: "At least one field must be provided for update.",
    }),
});
export const deleteUserSchema = z.object({ params: z.object({ id: objectIdSchema }) });
export const getUserSchema = z.object({ params: z.object({ id: objectIdSchema }) });
export const listUsersSchema = z.object({
    query: z.object({ email: z.email().transform((email) => email.trim().toLowerCase()).optional() }),
});

export type CreateUserSchema = z.infer<typeof createUserSchema>;
export type UpdateUserSchema = z.infer<typeof updateUserSchema>;
export type DeleteUserSchema = z.infer<typeof deleteUserSchema>;
export type GetUserSchema = z.infer<typeof getUserSchema>;
