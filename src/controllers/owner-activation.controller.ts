import type { Request, Response } from "express";
import * as ownerActivationService from "../services/owner-activation.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";

/** POST /api/v1/auth/owner/activate — completes a one-time invited Owner activation. */
export const activateOwner = catchAsync(async (req: Request, res: Response) => {
    // Submitted credentials and responses must never be cached.
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");

    const { body } = req.validated as {
        body: { email: string; temporaryPassword: string; newPassword: string };
    };

    const result = await ownerActivationService.activateOwnerAccount(body);
    return ApiResponse.ok(res, result, "Owner account activated. Sign in with your new password.");
});
