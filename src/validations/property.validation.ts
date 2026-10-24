import { z } from "zod";
import { objectIdSchema } from "./common.validation.js";

export const createPropertySchema = z.object({
    body: z.object({
        name: z.string().trim().min(2).max(120),
        address: z.string().trim().max(500).optional(),
    }),
});

export const propertyIdParamsSchema = z.object({ params: z.object({ propertyId: objectIdSchema }) });

export const addPropertyMembershipSchema = z.object({
    params: z.object({ propertyId: objectIdSchema }),
    body: z.object({
        userId: objectIdSchema,
        role: z.enum(["owner", "tenant"]),
        /** Required to activate a Tenant; omitted means membership remains pending. */
        tenantId: objectIdSchema.nullable().optional(),
    }),
});

export const updatePropertyMembershipSchema = z.object({
    params: z.object({ propertyId: objectIdSchema, membershipId: objectIdSchema }),
    body: z.object({
        role: z.enum(["owner", "tenant"]).optional(),
        status: z.enum(["pending", "active", "revoked"]).optional(),
        tenantId: objectIdSchema.nullable().optional(),
    }).refine((body) => Object.keys(body).length > 0, { message: "At least one membership field must be provided." }),
});

export const membershipIdParamsSchema = z.object({ params: z.object({ propertyId: objectIdSchema, membershipId: objectIdSchema }) });

export type CreatePropertyInput = z.infer<typeof createPropertySchema>["body"];
export type AddPropertyMembershipInput = z.infer<typeof addPropertyMembershipSchema>["body"];
export type UpdatePropertyMembershipInput = z.infer<typeof updatePropertyMembershipSchema>["body"];
