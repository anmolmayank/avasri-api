/** Allows property creation only to an Owner who already has an active Owner membership. */
import type { NextFunction, Request, Response } from "express";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

const authorizeAnyOwner = async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
        if (!req.user) throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication is required.");
        if (req.user.accountStatus !== "active") throw new ApiError(httpStatus.FORBIDDEN, "An active account is required.");
        const ownerMembership = await membershipRepository.findAnyOwnerMembership(String(req.user._id));
        if (!ownerMembership) throw new ApiError(httpStatus.FORBIDDEN, "An existing Owner membership is required to create another property.");
        next();
    } catch (error) {
        next(error);
    }
};

export default authorizeAnyOwner;
