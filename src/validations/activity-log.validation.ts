
/**
 * Activity Log Validation
 *
 * Validates the Platform Admin audit-log filters and detail parameters.
 */

import { z } from "zod";

/** Filters exposed exclusively through the global Platform Admin audit view. */
export const getAdminActivityLogsSchema = z.object({
    query: z.object({
        skip: z.coerce.number().int().min(0).default(0),
        limit: z.coerce.number().int().min(1).max(100).default(20),
        propertyId: z.string().trim().min(1).max(100).optional(),
        actorId: z.string().trim().min(1).max(100).optional(),
        actorRole: z.enum(["platform_admin", "owner", "tenant", "unassigned"]).optional(),
        action: z.string().trim().min(1).max(100).optional(),
    }),
});

/**
 * Schema for retrieving an Activity Log by ID.
 */
export const activityLogIdSchema = z.object({
    params: z.object({
        activityId: z.string()
            .trim()
            .min(1, "Activity ID is required"),
    }),
});

/**
 * Inferred TypeScript types.
 */
export type ActivityLogIdParams = z.infer<
    typeof activityLogIdSchema
>["params"];

export type GetAdminActivityLogsQuery = z.infer<
    typeof getAdminActivityLogsSchema
>["query"];
