import { Types } from "mongoose";
import PropertyMembershipModel from "../models/property-membership.model.js";
import type { MembershipStatus, PropertyRole } from "../models/property-membership.model.js";

export const createMembership = (data: {
    userId: string;
    propertyId: string;
    role: PropertyRole;
    status?: MembershipStatus;
    tenantId?: string | null;
    grantedBy?: string | null;
}) => PropertyMembershipModel.create({
    userId: new Types.ObjectId(data.userId),
    propertyId: new Types.ObjectId(data.propertyId),
    role: data.role,
    status: data.status ?? "active",
    tenantId: data.tenantId ? new Types.ObjectId(data.tenantId) : null,
    grantedBy: data.grantedBy ? new Types.ObjectId(data.grantedBy) : null,
});

export const findMembership = (userId: string, propertyId: string) =>
    PropertyMembershipModel.findOne({ userId, propertyId }).lean();

export const findActiveMembership = (userId: string, propertyId: string) =>
    PropertyMembershipModel.findOne({ userId, propertyId, status: "active" }).lean();

export const findMembershipsForUser = (userId: string) =>
    PropertyMembershipModel.find({ userId, status: { $in: ["active", "pending"] } }).sort({ createdAt: 1 }).lean();

export const findMembershipsForProperty = (propertyId: string) =>
    PropertyMembershipModel.find({ propertyId }).sort({ createdAt: -1 }).lean();

export const findAnyOwnerMembership = (userId: string) =>
    PropertyMembershipModel.findOne({ userId, role: "owner", status: "active" }).lean();

export const findActiveMembershipsByUserIds = (userIds: string[], propertyId: string) =>
    PropertyMembershipModel.find({ userId: { $in: userIds }, propertyId, status: "active" }).lean();

export const findMembershipByTenant = (tenantId: string, propertyId?: string) =>
    PropertyMembershipModel.findOne({ tenantId, ...(propertyId ? { propertyId } : {}) }).lean();

export const findMembershipById = (membershipId: string) => PropertyMembershipModel.findById(membershipId).lean();

export const updateMembership = (membershipId: string, update: {
    role?: PropertyRole;
    status?: MembershipStatus;
    tenantId?: string | null;
}) => PropertyMembershipModel.findByIdAndUpdate(
    membershipId,
    {
        ...(update.role !== undefined ? { role: update.role } : {}),
        ...(update.status !== undefined ? { status: update.status } : {}),
        ...(update.tenantId !== undefined ? { tenantId: update.tenantId ? new Types.ObjectId(update.tenantId) : null } : {}),
    },
    { new: true, runValidators: true },
).lean();

export const updateMembershipForUserAndProperty = (
    userId: string,
    propertyId: string,
    update: Record<string, unknown>,
) => PropertyMembershipModel.findOneAndUpdate(
    { userId, propertyId },
    update,
    { new: true, runValidators: true },
).lean();

export const deleteMembership = (membershipId: string) =>
    PropertyMembershipModel.findByIdAndDelete(membershipId).lean();

export const unlinkTenant = (tenantId: string, propertyId: string) =>
    PropertyMembershipModel.updateOne(
        { tenantId, propertyId },
        { $set: { tenantId: null, status: "pending" } },
        { runValidators: true },
    );

export const deleteMembershipsForUser = (userId: string) =>
    PropertyMembershipModel.deleteMany({ userId });

export const toId = (value: Types.ObjectId | string) => value.toString();
