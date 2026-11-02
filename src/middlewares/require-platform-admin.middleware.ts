import type { RequestHandler } from "express";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";

/**
 * Enforce the global platform-admin role from the persisted user loaded by
 * authenticate middleware. PropertyMembership owner/tenant roles do not qualify.
 */
const requirePlatformAdmin: RequestHandler = (req, _res, next): void => {
    if (
        !req.user ||
        req.user.accountStatus !== "active" ||
        req.user.platformRole !== "platform_admin"
    ) {
        next(new ApiError(httpStatus.FORBIDDEN, "Platform administrator access is required."));
        return;
    }

    next();
};

export default requirePlatformAdmin;
