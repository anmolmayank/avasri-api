import type { Request, Response } from "express";
import * as adminOwnerService from "../services/admin-owner.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import ApiError from "../utils/ApiError.js";
import catchAsync from "../utils/catchAsync.js";
import { httpStatus } from "../constants/httpStatus.js";
import { recordActivity } from "../services/activity-log.service.js";

const getActorId = (req: Request): string => {
    if (!req.user) {
        throw new ApiError(httpStatus.UNAUTHORIZED, "Authentication is required.");
    }
    return String(req.user._id);
};

/** Prevent one-time temporary credentials from being cached by browsers or intermediaries. */
const setNoStoreHeaders = (res: Response): void => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
};

export const createOwner = catchAsync(async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const { body } = req.validated as { body: { name: string; email: string } };
    const result = await adminOwnerService.createOwner(body, getActorId(req));
    if (!result) throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Owner provisioning did not return a result.");
    await recordActivity({ actor_id: getActorId(req), actor_role: "platform_admin", action: "OWNER_INVITED", description: `Invited Owner ${result.owner.id}.`, target_type: "user", target_id: result.owner.id });
    return ApiResponse.created(res, result, "Owner account created. Share the temporary credential securely.");
});

export const createOwnerWithProperty = catchAsync(async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const { body } = req.validated as {
        body: {
            owner: { name: string; email: string };
            property: { name: string; address?: string };
        };
    };
    const result = await adminOwnerService.createOwnerWithProperty(
        body.owner,
        body.property,
        getActorId(req),
    );
    if (!result) throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Owner onboarding did not return a result.");
    await recordActivity({ actor_id: getActorId(req), actor_role: "platform_admin", property_id: result.property?.id ?? null, action: "OWNER_AND_PROPERTY_CREATED", description: `Invited Owner ${result.owner.id} and created their first property.`, target_type: "user", target_id: result.owner.id });
    return ApiResponse.created(res, result, "Owner and first property created successfully.");
});

export const createPropertyForOwner = catchAsync(async (req: Request, res: Response) => {
    const { body } = req.validated as {
        body: { name: string; address?: string; ownerId: string };
    };
    const result = await adminOwnerService.createPropertyForOwner(body, getActorId(req));
    if (!result) throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Property creation did not return a result.");
    await recordActivity({ actor_id: getActorId(req), actor_role: "platform_admin", property_id: result.property.id, action: "PROPERTY_CREATED_FOR_OWNER", description: `Created property ${result.property.id} for Owner ${body.ownerId}.`, target_type: "property", target_id: result.property.id });
    return ApiResponse.created(res, result, "Property created and Owner assigned successfully.");
});

export const assignOwnerToProperty = catchAsync(async (req: Request, res: Response) => {
    const { params, body } = req.validated as {
        params: { propertyId: string };
        body: { ownerId: string };
    };
    const result = await adminOwnerService.assignOwnerToProperty(
        params.propertyId,
        body.ownerId,
        getActorId(req),
    );
    if (!result) throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Owner assignment did not return a result.");
    await recordActivity({ actor_id: getActorId(req), actor_role: "platform_admin", property_id: params.propertyId, action: "OWNER_ASSIGNED_TO_PROPERTY", description: `Assigned Owner ${body.ownerId} to property ${params.propertyId}.`, target_type: "property_membership", target_id: result.membershipId });
    return ApiResponse.created(res, result, "Owner assigned to property successfully.");
});

export const reissueOwnerActivationCredential = catchAsync(async (req: Request, res: Response) => {
    setNoStoreHeaders(res);
    const { params } = req.validated as { params: { ownerId: string } };
    const result = await adminOwnerService.reissueOwnerActivationCredential(
        params.ownerId,
        getActorId(req),
    );
    await recordActivity({ actor_id: getActorId(req), actor_role: "platform_admin", action: "OWNER_ACTIVATION_CREDENTIAL_REISSUED", description: `Reissued an activation credential for Owner ${params.ownerId}.`, target_type: "user", target_id: params.ownerId });
    return ApiResponse.ok(res, result, "Temporary activation credential reissued. Share it securely.");
});

export const listOwners = catchAsync(async (req: Request, res: Response) => {
    const { query } = req.validated as {
        query: { page: number; limit: number; search?: string };
    };
    const result = await adminOwnerService.listOwners(query);
    return ApiResponse.ok(res, result, "Owner directory fetched successfully.");
});

export const getOwnerDetails = catchAsync(async (req: Request, res: Response) => {
    const { params } = req.validated as { params: { ownerId: string } };
    const result = await adminOwnerService.getOwnerDetails(params.ownerId);
    return ApiResponse.ok(res, result, "Owner details fetched successfully.");
});

export const listProperties = catchAsync(async (req: Request, res: Response) => {
    const { query } = req.validated as {
        query: { page: number; limit: number; search?: string };
    };
    const result = await adminOwnerService.listAdminProperties(query);
    return ApiResponse.ok(res, result, "Property directory fetched successfully.");
});

export const getPropertyDetails = catchAsync(async (req: Request, res: Response) => {
    const { params } = req.validated as { params: { propertyId: string } };
    const result = await adminOwnerService.getAdminPropertyDetails(params.propertyId);
    return ApiResponse.ok(res, result, "Property details fetched successfully.");
});
