import type { Request, Response } from "express";
import * as propertyService from "../services/property.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";
import type { AddPropertyMembershipInput, CreatePropertyInput, UpdatePropertyMembershipInput } from "../validations/property.validation.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";
import { recordActivity } from "../services/activity-log.service.js";

const audit = (propertyId: string, actorId: string, action: string, description: string, targetType: string, targetId: string) =>
    recordActivity({ property_id: propertyId, actor_id: actorId, actor_role: "owner", action, description, target_type: targetType, target_id: targetId });

const assertSelectedProperty = (req: Request, pathPropertyId: string) => {
    if (!req.propertyContext || req.propertyContext.propertyId !== pathPropertyId) {
        throw new ApiError(httpStatus.BAD_REQUEST, "The propertyId in the URL must match X-Property-Id.");
    }
};

export const listMyProperties = catchAsync(async (req: Request, res: Response) => {
    const properties = await propertyService.listMyProperties(String(req.user!._id));
    return ApiResponse.ok(res, properties, "Your property memberships were fetched successfully.");
});

export const createProperty = catchAsync(async (req: Request, res: Response) => {
    const body = req.validated.body as CreatePropertyInput;
    const property = await propertyService.createProperty(String(req.user!._id), body);
    await audit(String(property.property._id), String(req.user!._id), "PROPERTY_CREATED", `Created property \"${property.property.name}\".`, "property", String(property.property._id));
    return ApiResponse.created(res, property, "Property created successfully.");
});

export const getMembers = catchAsync(async (req: Request, res: Response) => {
    const { propertyId } = req.validated.params as { propertyId: string };
    assertSelectedProperty(req, propertyId);
    const members = await propertyService.getPropertyMembers(propertyId);
    return ApiResponse.ok(res, members, "Property memberships fetched successfully.");
});

export const addMember = catchAsync(async (req: Request, res: Response) => {
    const { propertyId } = req.validated.params as { propertyId: string };
    assertSelectedProperty(req, propertyId);
    const body = req.validated.body as AddPropertyMembershipInput;
    const membership = await propertyService.addPropertyMembership({
        propertyId,
        userId: body.userId,
        role: body.role,
        tenantId: body.tenantId,
        grantedBy: String(req.user!._id),
    });
    await audit(propertyId, String(req.user!._id), "MEMBERSHIP_CREATED", `Added a ${body.role} membership for user ${body.userId}.`, "property_membership", String(membership.membershipId ?? body.userId));
    return ApiResponse.created(res, membership, "Property membership created successfully.");
});

export const updateMember = catchAsync(async (req: Request, res: Response) => {
    const { propertyId, membershipId } = req.validated.params as { propertyId: string; membershipId: string };
    assertSelectedProperty(req, propertyId);
    const body = req.validated.body as UpdatePropertyMembershipInput;
    const membership = await propertyService.updatePropertyMembership(propertyId, membershipId, String(req.user!._id), body);
    await audit(propertyId, String(req.user!._id), "MEMBERSHIP_UPDATED", `Updated membership ${membershipId}.`, "property_membership", membershipId);
    return ApiResponse.ok(res, membership, "Property membership updated successfully.");
});

export const revokeMember = catchAsync(async (req: Request, res: Response) => {
    const { propertyId, membershipId } = req.validated.params as { propertyId: string; membershipId: string };
    assertSelectedProperty(req, propertyId);
    const result = await propertyService.revokePropertyMembership(propertyId, membershipId, String(req.user!._id));
    await audit(propertyId, String(req.user!._id), "MEMBERSHIP_REVOKED", `Revoked membership ${membershipId}.`, "property_membership", membershipId);
    return ApiResponse.ok(res, result, "Property membership revoked successfully.");
});
