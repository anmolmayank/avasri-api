import type { Request, Response } from "express";

import {
    getActivityLogById,
    getActivityLogs,
} from "../services/activity-log.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";
import type {
    ActivityLogIdParams,
    GetAdminActivityLogsQuery,
} from "../validations/activity-log.validation.js";

/**
 * Global audit reads intentionally live behind Platform Admin authorization.
 * No property header is accepted: administrators may review activity across
 * properties, while optional filters are passed only to the trusted service.
 */
export const listAdminActivityLogs = catchAsync(async (req: Request, res: Response) => {
    const query = req.validated.query as GetAdminActivityLogsQuery;
    const result = await getActivityLogs(query);
    return ApiResponse.ok(res, result, "Activity logs fetched successfully.");
});

/** Return one immutable audit event by ID for the Admin activity-log detail view. */
export const getAdminActivityLog = catchAsync(async (req: Request, res: Response) => {
    const { activityId } = req.validated.params as ActivityLogIdParams;
    const result = await getActivityLogById(activityId);
    return ApiResponse.ok(res, result, "Activity log fetched successfully.");
});
