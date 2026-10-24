import type { NextFunction, Request, Response } from "express";
import { Types } from "mongoose";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

/**
 * Resolves the caller's active membership for X-Property-Id.
 * A JWT authenticates identity; it does not itself grant a property role.
 */
const resolvePropertyContext = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
        if (!req.user) throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication is required.");
        if (req.user.accountStatus !== "active") {
            throw new ApiError(httpStatus.FORBIDDEN, "This account is pending activation or has been disabled.");
        }

        const propertyId = req.header("X-Property-Id")?.trim();
        if (!propertyId) {
            throw new ApiError(httpStatus.BAD_REQUEST, "X-Property-Id header is required for property-scoped operations.");
        }
        if (!Types.ObjectId.isValid(propertyId)) {
            throw new ApiError(httpStatus.BAD_REQUEST, "X-Property-Id must be a valid property ID.");
        }

        const membership = await membershipRepository.findActiveMembership(String(req.user._id), propertyId);
        if (!membership) {
            throw new ApiError(httpStatus.FORBIDDEN, "You do not have active access to this property.");
        }

        req.propertyContext = {
            membershipId: membership._id.toString(),
            propertyId: membership.propertyId.toString(),
            role: membership.role,
            status: membership.status,
            tenantId: membership.tenantId ? membership.tenantId.toString() : null,
        };
        next();
    } catch (error) {
        next(error);
    }
};

export default resolvePropertyContext;
