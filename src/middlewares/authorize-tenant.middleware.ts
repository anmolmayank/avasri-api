/** Restricts access to an active tenant membership for the selected property. */
import type { NextFunction, Request, Response } from "express";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

const authorizeTenant = (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
        next(new ApiError(httpStatus.UNAUTHORIZED, "Authentication is required."));
        return;
    }
    if (!req.propertyContext || req.propertyContext.role !== "tenant") {
        next(new ApiError(httpStatus.FORBIDDEN, "Tenant access is required for the selected property."));
        return;
    }
    if (!req.propertyContext.tenantId) {
        next(new ApiError(httpStatus.FORBIDDEN, "This tenant membership is not linked to a tenant record."));
        return;
    }
    next();
};

export default authorizeTenant;
