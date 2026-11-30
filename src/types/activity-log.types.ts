
/**
 * Activity Log Types
 *
 * These interfaces describe the contract between
 * Node.js and the FastAPI Activity Log endpoints.
 */

/**
 * Payload required to create an activity log.
 */
export type ActivityActorRole = "platform_admin" | "owner" | "tenant" | "unassigned";

/** Server-generated event sent only by the Node API to the audit service. */
export interface CreateActivityLogRequest {
    /** A property is absent for global Platform Admin and authentication events. */
    property_id?: string | null;
    actor_id: string;
    /** Snapshot at the time of the event; never inferred during a later read. */
    actor_role: ActivityActorRole;
    action: string;
    description: string;
    target_type?: string | null;
    target_id?: string | null;
}

/**
 * Activity Log returned by FastAPI.
 */
export interface ActivityLogResponse {
    id: string;
    property_id: string | null;
    actor_id: string;
    actor_role: ActivityActorRole;
    action: string;
    description: string;
    target_type: string | null;
    target_id: string | null;
    created_at: string;
}

/**
 * Paginated Activity Log list response.
 */
export interface ActivityLogListResponse {
    items: ActivityLogResponse[];
    total: number;
}
