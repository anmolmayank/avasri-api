/** Enforces owner access within the property selected by X-Property-Id. */
import type { NextFunction, Request, Response } from "express";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

const authorizeOwner = (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
        next(new ApiError(httpStatus.UNAUTHORIZED, "Authentication is required."));
        return;
    }
    if (!req.propertyContext) {
        next(new ApiError(httpStatus.FORBIDDEN, "A verified property membership is required."));
        return;
    }
    if (req.propertyContext.role !== "owner") {
        next(new ApiError(httpStatus.FORBIDDEN, "Owner access is required for the selected property."));
        return;
    }
    next();
};

export default authorizeOwner;
