import { Router } from "express";

import authenticate from "../middlewares/auth.middleware.js";
import requirePlatformAdmin from "../middlewares/require-platform-admin.middleware.js";
import validate from "../middlewares/validate.middleware.js";
import {
    getAdminActivityLog,
    listAdminActivityLogs,
} from "../controllers/admin-activity-log.controller.js";
import {
    activityLogIdSchema,
    getAdminActivityLogsSchema,
} from "../validations/activity-log.validation.js";

const router = Router();

// Audit data can reveal cross-property activity; only Platform Admins may read it.
router.use(authenticate, requirePlatformAdmin);

/**
 * @openapi
 * /admin/activity-logs:
 *   get:
 *     tags: [Activity Logs]
 *     summary: List platform audit events
 *     description: Platform Admin only. Events are immutable and can be filtered by property, actor, role, or action.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: skip, schema: { type: integer, minimum: 0, default: 0 } }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100, default: 20 } }
 *       - { in: query, name: propertyId, schema: { type: string } }
 *       - { in: query, name: actorId, schema: { type: string } }
 *       - { in: query, name: actorRole, schema: { type: string, enum: [platform_admin, owner, tenant, unassigned] } }
 *       - { in: query, name: action, schema: { type: string } }
 *     responses:
 *       '200': { description: Paginated immutable audit events. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Platform Admin access required. }
 */
router.get("/", validate(getAdminActivityLogsSchema), listAdminActivityLogs);

/**
 * @openapi
 * /admin/activity-logs/{activityId}:
 *   get:
 *     tags: [Activity Logs]
 *     summary: Get one platform audit event
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: activityId, required: true, schema: { type: string } }
 *     responses:
 *       '200': { description: Immutable audit event. }
 *       '404': { description: Activity event not found. }
 */
router.get("/:activityId", validate(activityLogIdSchema), getAdminActivityLog);

export default router;
