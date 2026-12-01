import type { Request, Response } from "express";
import * as authService from "../services/auth.service.js";
import * as adminAuthService from "../services/admin-auth.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";
import { recordActivity } from "../services/activity-log.service.js";

/** POST /api/v1/auth/login — existing Owner/Tenant login contract. */
export const login = catchAsync(async (req: Request, res: Response) => {
    const { body } = req.validated;
    const result = await authService.login(
        body as { email: string; password: string },
    );
    const roles = new Set(result.user.memberships.filter((membership) => membership.status === "active").map((membership) => membership.role));
    const actorRole = roles.size === 1 && roles.has("owner") ? "owner" : roles.size === 1 && roles.has("tenant") ? "tenant" : "unassigned";
    await recordActivity({ actor_id: result.user._id, actor_role: actorRole, action: "USER_LOGIN", description: "Signed in to the property application.", target_type: "user", target_id: result.user._id });

    return ApiResponse.ok(res, result, "Login successful.");
});

/** POST /api/v1/auth/admin/login — accepts only active Platform Admin accounts. */
export const loginAdmin = catchAsync(async (req: Request, res: Response) => {
    // Prevent browsers and intermediary caches from storing authentication responses.
    res.setHeader("Cache-Control", "no-store");

    const { body } = req.validated;
    const result = await adminAuthService.loginAdmin(
        body as { email: string; password: string },
    );
    await recordActivity({ actor_id: result.user._id, actor_role: "platform_admin", action: "PLATFORM_ADMIN_LOGIN", description: "Signed in to the Admin application.", target_type: "user", target_id: result.user._id });

    return ApiResponse.ok(res, result, "Admin login successful.");
});

/** GET /api/v1/auth/me — existing Vite identity and property-membership endpoint. */
export const getCurrentUser = catchAsync(async (req: Request, res: Response) => {
    if (!req.user) {
        throw new ApiError(
            httpStatus.UNAUTHORIZED,
            "Authentication is required.",
        );
    }

    const identity = await authService.getIdentityWithMemberships(
        String(req.user._id),
    );

    return ApiResponse.ok(res, identity, "Current user fetched successfully.");
});

/** GET /api/v1/auth/admin/me — persisted Admin identity for Next.js session restoration. */
export const getCurrentAdmin = catchAsync(async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "no-store");

    if (!req.user) {
        throw new ApiError(
            httpStatus.UNAUTHORIZED,
            "Authentication is required.",
        );
    }

    const identity = await adminAuthService.getAdminIdentity(
        String(req.user._id),
    );

    return ApiResponse.ok(res, identity, "Admin identity fetched successfully.");
});

/**
 * POST /api/v1/auth/admin/password/change
 * Changes only the password belonging to the authenticated Platform Admin.
 */
export const changeOwnAdminPassword = catchAsync(
    async (req: Request, res: Response) => {
        res.setHeader("Cache-Control", "no-store");

        if (!req.user) {
            throw new ApiError(
                httpStatus.UNAUTHORIZED,
                "Authentication is required.",
            );
        }

        const { body } = req.validated as {
            body: {
                currentPassword: string;
                newPassword: string;
            };
        };

        // Never accept a target user ID from the request; use the verified JWT identity.
        const result = await adminAuthService.changeOwnAdminPassword(
            String(req.user._id),
            body,
        );
        await recordActivity({ actor_id: String(req.user._id), actor_role: "platform_admin", action: "PLATFORM_ADMIN_PASSWORD_CHANGED", description: "Changed their Admin password.", target_type: "user", target_id: String(req.user._id) });

        return ApiResponse.ok(
            res,
            result,
            "Password updated successfully. Please sign in again.",
        );
    },
);
