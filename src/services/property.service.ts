import { Types } from "mongoose";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";
import * as propertyRepository from "../repositories/property.repository.js";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import * as userRepository from "../repositories/user.repository.js";
import * as tenantRepository from "../repositories/tenant.repository.js";
import type { PropertyRole } from "../models/property-membership.model.js";

export const listMyProperties = async (userId: string) => {
    const memberships = await membershipRepository.findMembershipsForUser(userId);
    const properties = await propertyRepository.findPropertiesByIds(memberships.map((m) => m.propertyId.toString()));
    const propertyById = new Map<string, (typeof properties)[number]>();
    for (const property of properties) propertyById.set(property._id.toString(), property);
    return memberships.map((membership) => ({
        membershipId: membership._id.toString(),
        propertyId: membership.propertyId.toString(),
        property: propertyById.get(membership.propertyId.toString()) ?? null,
        role: membership.role,
        status: membership.status,
        tenantId: membership.tenantId ? membership.tenantId.toString() : null,
    }));
};

/** Only an already-authorized Owner can create another property. */
export const createProperty = async (userId: string, data: { name: string; address?: string }) => {
    const ownerMembership = await membershipRepository.findAnyOwnerMembership(userId);
    if (!ownerMembership) throw new ApiError(httpStatus.FORBIDDEN, "An active Owner membership is required to create another property.");

    const user = await userRepository.findById(userId);
    if (!user) throw new ApiError(httpStatus.NOT_FOUND, "User not found.");

    const property = await propertyRepository.createProperty({ name: data.name, address: data.address, createdBy: userId });
    try {
        await membershipRepository.createMembership({
            userId,
            propertyId: property._id.toString(),
            role: "owner",
            status: "active",
            grantedBy: userId,
        });
        await userRepository.activateAccount(userId);
    } catch (error) {
        await propertyRepository.deletePropertyById(property._id.toString());
        throw error;
    }
    return {
        property: property.toObject(),
        role: "owner" as const,
        status: "active" as const,
    };
};

export const getPropertyMembers = async (propertyId: string) => {
    const memberships = await membershipRepository.findMembershipsForProperty(propertyId);
    const output = [];
    for (const membership of memberships) {
        const [user, tenant] = await Promise.all([
            userRepository.findById(membership.userId.toString()),
            membership.tenantId
                ? tenantRepository.findTenantById(membership.tenantId.toString(), propertyId)
                : Promise.resolve(null),
        ]);
        output.push({
            membershipId: membership._id.toString(),
            user: user ? { _id: user._id.toString(), name: user.name, email: user.email, accountStatus: user.accountStatus } : null,
            propertyId: membership.propertyId.toString(),
            role: membership.role,
            status: membership.status,
            tenantId: membership.tenantId ? membership.tenantId.toString() : null,
            tenantName: tenant?.tenantName ?? null,
            apartmentNumber: tenant?.apartmentNumber ?? null,
            createdAt: membership.createdAt,
            updatedAt: membership.updatedAt,
        });
    }
    return output;
};

export const addPropertyMembership = async (input: {
    propertyId: string;
    userId: string;
    grantedBy: string;
    role: PropertyRole;
    tenantId?: string | null;
}) => {
    if (!Types.ObjectId.isValid(input.propertyId) || !Types.ObjectId.isValid(input.userId)) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Invalid property or user ID.");
    }
    const [property, user, existing] = await Promise.all([
        propertyRepository.findPropertyById(input.propertyId),
        userRepository.findById(input.userId),
        membershipRepository.findMembership(input.userId, input.propertyId),
    ]);
    if (!property) throw new ApiError(httpStatus.NOT_FOUND, "Property not found.");
    if (!user) throw new ApiError(httpStatus.NOT_FOUND, "Registered user account not found. Ask the person to register first.");
    if (user.accountStatus === "disabled") throw new ApiError(httpStatus.CONFLICT, "This user account is disabled and cannot receive a membership.");
    if (existing) {
        if (existing.status !== "revoked") {
            throw new ApiError(httpStatus.CONFLICT, "This user already has a membership for this property. Update the existing membership instead.");
        }
        throw new ApiError(httpStatus.CONFLICT, "A revoked membership already exists. Reactivate it through PATCH /properties/:propertyId/memberships/:membershipId.");
    }

    let tenantId: string | null = input.tenantId ?? null;
    let status: "active" | "pending" = "active";
    if (input.role === "tenant") {
        if (tenantId) {
            const tenant = await tenantRepository.findTenantById(tenantId, input.propertyId);
            if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant record not found in the selected property.");
            const existingTenantMembership = await membershipRepository.findMembershipByTenant(tenantId, input.propertyId);
            if (existingTenantMembership) throw new ApiError(httpStatus.CONFLICT, "This tenant record is already linked to another account.");
        } else {
            status = "pending";
        }
    } else if (tenantId) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Only Tenant memberships can link to a tenant record.");
    }

    const membership = await membershipRepository.createMembership({
        userId: input.userId,
        propertyId: input.propertyId,
        role: input.role,
        status,
        tenantId,
        grantedBy: input.grantedBy,
    });
    if (status === "active") await userRepository.activateAccount(input.userId);

    return {
        membershipId: membership._id.toString(),
        userId: membership.userId.toString(),
        propertyId: membership.propertyId.toString(),
        role: membership.role,
        status: membership.status,
        tenantId: membership.tenantId ? membership.tenantId.toString() : null,
    };
};

const ensureNotLastOwner = async (propertyId: string, membershipIdToExclude: string) => {
    const members = await membershipRepository.findMembershipsForProperty(propertyId);
    const otherOwners = members.filter((m) => m.role === "owner" && m.status === "active" && m._id.toString() !== membershipIdToExclude);
    if (!otherOwners.length) throw new ApiError(httpStatus.CONFLICT, "A property must retain at least one active Owner.");
};

export const updatePropertyMembership = async (
    propertyId: string,
    membershipId: string,
    actorId: string,
    update: { role?: PropertyRole; status?: "pending" | "active" | "revoked"; tenantId?: string | null },
) => {
    if (!Types.ObjectId.isValid(membershipId)) throw new ApiError(httpStatus.BAD_REQUEST, "Invalid membership ID.");
    const current = await membershipRepository.findMembershipById(membershipId);
    if (!current || current.propertyId.toString() !== propertyId) throw new ApiError(httpStatus.NOT_FOUND, "Property membership not found.");
    if (current.userId.toString() === actorId && (update.role !== undefined || update.status === "revoked")) {
        throw new ApiError(httpStatus.BAD_REQUEST, "You cannot change or revoke your own Owner membership.");
    }

    const nextRole = update.role ?? current.role;
    const nextStatus = update.status ?? current.status;
    const nextTenantId = nextStatus === "revoked" || (update.role !== undefined && update.role !== "tenant")
        ? null
        : update.tenantId === undefined ? current.tenantId?.toString() ?? null : update.tenantId;

    if (current.role === "owner" && current.status === "active" && (nextRole !== "owner" || nextStatus !== "active")) {
        await ensureNotLastOwner(propertyId, membershipId);
    }
    if (nextRole === "tenant") {
        if (nextTenantId) {
            const tenant = await tenantRepository.findTenantById(nextTenantId, propertyId);
            if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant record not found in the selected property.");
            const linked = await membershipRepository.findMembershipByTenant(nextTenantId, propertyId);
            if (linked && linked._id.toString() !== membershipId) throw new ApiError(httpStatus.CONFLICT, "This tenant record is already linked to another account.");
        } else if (nextStatus === "active") {
            throw new ApiError(httpStatus.BAD_REQUEST, "An active Tenant membership must be linked to a tenant record.");
        }
    } else if (nextTenantId) {
        throw new ApiError(httpStatus.BAD_REQUEST, "Only Tenant memberships can link to a tenant record.");
    }

    const updated = await membershipRepository.updateMembership(membershipId, {
        role: nextRole,
        status: nextStatus,
        tenantId: nextTenantId,
    });
    if (!updated) throw new ApiError(httpStatus.NOT_FOUND, "Property membership not found.");
    if (nextStatus === "active") await userRepository.activateAccount(updated.userId.toString());
    return {
        membershipId: updated._id.toString(),
        userId: updated.userId.toString(),
        propertyId: updated.propertyId.toString(),
        role: updated.role,
        status: updated.status,
        tenantId: updated.tenantId ? updated.tenantId.toString() : null,
    };
};

export const revokePropertyMembership = async (propertyId: string, membershipId: string, actorId: string) => {
    const current = await membershipRepository.findMembershipById(membershipId);
    if (!current || current.propertyId.toString() !== propertyId) throw new ApiError(httpStatus.NOT_FOUND, "Property membership not found.");
    if (current.userId.toString() === actorId) throw new ApiError(httpStatus.BAD_REQUEST, "You cannot revoke your own membership.");
    if (current.role === "owner" && current.status === "active") await ensureNotLastOwner(propertyId, membershipId);
    const updated = await membershipRepository.updateMembership(membershipId, { status: "revoked", tenantId: null });
    return { membershipId: updated!._id.toString(), status: "revoked" as const };
};
