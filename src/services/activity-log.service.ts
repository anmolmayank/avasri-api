
/**
 * Activity Log Service
 *
 * Responsibilities:
 * - Create activity logs through FastAPI.
 * - Retrieve activity logs with pagination.
 * - Retrieve an activity log by ID.
 *
 * MongoDB access remains inside FastAPI.
 */

import { fastApiRequest } from "../clients/fastapi.client.js";
import { env } from "../config/env.js";

import type {
    ActivityLogResponse,
    ActivityLogListResponse,
    ActivityActorRole,
    CreateActivityLogRequest,
} from "../types/activity-log.types.js";

/**
 * FastAPI endpoint for Activity Log operations.
 */
const ACTIVITY_LOGS_PATH = "api/v1/activity-logs";

/** Header added only to trusted Node-to-FastAPI audit traffic. */
const auditHeaders = () => ({
    ...(env.fastApiAuditToken ? { "X-Internal-Audit-Token": env.fastApiAuditToken } : {}),
});

/**
 * Create an activity log.
 */
export async function createActivityLog(
    payload: CreateActivityLogRequest,
): Promise<ActivityLogResponse> {
    return fastApiRequest<ActivityLogResponse>(
        ACTIVITY_LOGS_PATH,
        {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...auditHeaders(),
            },
            body: JSON.stringify(payload),
        },
    );
}

/**
 * Persist a server-generated audit event without allowing audit infrastructure
 * outages to roll back an already-completed business operation. Callers should
 * await this so the write is attempted before sending the HTTP response.
 */
export async function recordActivity(
    payload: CreateActivityLogRequest,
): Promise<boolean> {
    try {
        await createActivityLog(payload);
        return true;
    } catch (error) {
        console.error("Failed to persist activity log.", {
            action: payload.action,
            error: error instanceof Error ? error.message : "Unknown error",
        });
        return false;
    }
}

/**
 * Retrieve activity logs with pagination.
 */
export async function getActivityLogs(
    input: {
        skip?: number;
        limit?: number;
        propertyId?: string;
        actorId?: string;
        actorRole?: ActivityActorRole;
        action?: string;
    } = {},
): Promise<ActivityLogListResponse> {
    const query = new URLSearchParams({
        skip: String(input.skip ?? 0),
        limit: String(input.limit ?? 20),
    });
    if (input.propertyId) query.set("property_id", input.propertyId);
    if (input.actorId) query.set("actor_id", input.actorId);
    if (input.actorRole) query.set("actor_role", input.actorRole);
    if (input.action) query.set("action", input.action);

    return fastApiRequest<ActivityLogListResponse>(
        `${ACTIVITY_LOGS_PATH}?${query.toString()}`,
        { method: "GET", headers: auditHeaders() },
    );
}

/** Retrieve any audit event by ID. Authorization is enforced by the Node route. */
export async function getActivityLogById(
    activityId: string,
): Promise<ActivityLogResponse> {
    const encodedId = encodeURIComponent(activityId);
    return fastApiRequest<ActivityLogResponse>(
        `${ACTIVITY_LOGS_PATH}/${encodedId}`,
        { method: "GET", headers: auditHeaders() },
    );
}
