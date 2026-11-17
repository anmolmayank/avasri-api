import type { RequestHandler } from "express";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";

/**
 * Enforce the global platform-admin role using the persisted user
 * populated by the authenticate middleware.
 *
 * PropertyMembership owner/tenant roles do not grant Platform Admin access.
 */
const requirePlatformAdmin: RequestHandler = (req, _res, next): void => {
    const user = req.user;

    if (
        user?.accountStatus !== "active" ||
        user?.platformRole !== "platform_admin"
    ) {
        next(
            new ApiError(
                httpStatus.FORBIDDEN,
                "Platform administrator access is required.",
            ),
        );
        return;
    }

    next();
};

export default requirePlatformAdmin;