import { z } from "zod";
import { objectIdSchema } from "./common.validation.js";

/**
 * Normalize the email before checking its format. Zod validates a piped
 * schema after the trim/lowercase transforms have been applied, so valid
 * addresses with surrounding whitespace are accepted consistently.
 */
const ownerEmailSchema = z
    .string()
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address."));

const ownerIdentitySchema = z.object({
    name: z.string()
        .trim()
        .min(2, "Owner name must contain at least 2 characters.")
        .max(100),
    email: ownerEmailSchema,
}).strict();

const propertyDetailsSchema = z.object({
    name: z.string()
        .trim()
        .min(2, "Property name must contain at least 2 characters.")
        .max(120),
    address: z.string().trim().max(500).optional(),
}).strict();

/** Create a pending Owner account without assigning a property. */
export const createAdminOwnerSchema = z.object({
    body: ownerIdentitySchema,
});

/** Atomically create a pending Owner, first Property and Owner membership. */
export const createOwnerWithPropertySchema = z.object({
    body: z.object({
        owner: ownerIdentitySchema,
        property: propertyDetailsSchema,
    }).strict(),
});

/** Create a new Property and assign an existing regular account as its Owner. */
export const createPropertyForOwnerSchema = z.object({
    body: propertyDetailsSchema.extend({
        ownerId: objectIdSchema,
    }).strict(),
});

export const ownerIdParamsSchema = z.object({
    params: z.object({ ownerId: objectIdSchema }).strict(),
});

export const propertyIdParamsSchema = z.object({
    params: z.object({ propertyId: objectIdSchema }).strict(),
});

/** Assign an existing Owner (or an existing active regular account) to another Property. */
export const assignOwnerToPropertySchema = z.object({
    params: z.object({ propertyId: objectIdSchema }).strict(),
    body: z.object({ ownerId: objectIdSchema }).strict(),
});

const paginationQuerySchema = z.object({
    page: z.coerce.number().int().positive().default(1),
    limit: z.coerce.number().int().positive().max(100).default(20),
    search: z.string().trim().max(100).optional().default(""),
}).strict();

export const listAdminOwnersSchema = z.object({ query: paginationQuerySchema });
export const listAdminPropertiesSchema = z.object({ query: paginationQuerySchema });

export type CreateAdminOwnerInput = z.infer<typeof createAdminOwnerSchema>["body"];
export type CreateOwnerWithPropertyInput = z.infer<typeof createOwnerWithPropertySchema>["body"];
export type CreatePropertyForOwnerInput = z.infer<typeof createPropertyForOwnerSchema>["body"];
export type AssignOwnerToPropertyInput = z.infer<typeof assignOwnerToPropertySchema>["body"];
export type AdminOwnerIdParams = z.infer<typeof ownerIdParamsSchema>["params"];
export type AdminPropertyIdParams = z.infer<typeof propertyIdParamsSchema>["params"];
export type AdminDirectoryQuery = z.infer<typeof paginationQuerySchema>;
