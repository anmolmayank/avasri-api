import type { ClientSession, QueryFilter, Types } from "mongoose";
import UserModel from "../models/user.model.js";
import type { User } from "../models/user.model.js";
import PropertyModel from "../models/property.model.js";
import type { Property } from "../models/property.model.js";
import type { PropertyMembership } from "../models/property-membership.model.js";
import type { OwnerOnboarding } from "../models/owner-onboarding.model.js";
import type { OwnerActivationInvitation } from "../models/owner-activation-invitation.model.js";
import PropertyMembershipModel from "../models/property-membership.model.js";
import OwnerOnboardingModel from "../models/owner-onboarding.model.js";
import OwnerActivationInvitationModel from "../models/owner-activation-invitation.model.js";

/** Database writes used by Admin onboarding always receive the same transaction session. */
export const createUser = async (
    input: Omit<User, "createdAt" | "updatedAt">,
    session: ClientSession,
) => {
    const [user] = await UserModel.create([input], { session });
    return user;
};

export const findUserByEmail = (email: string, session: ClientSession) =>
    UserModel.findOne({ email }).select("_id name email accountStatus platformRole authTokenVersion createdAt updatedAt").session(session).lean();

export const findUserById = (userId: string, session: ClientSession) =>
    UserModel.findById(userId).select("_id name email accountStatus platformRole authTokenVersion createdAt updatedAt").session(session).lean();

export const updateTemporaryPassword = (userId: string, passwordHash: string, session: ClientSession) =>
    UserModel.findByIdAndUpdate(
        userId,
        {
            $set: { password: passwordHash, accountStatus: "pending" },
            $inc: { authTokenVersion: 1 },
        },
        { new: true, runValidators: true, session },
    ).select("-password").lean();

export const createProperty = async (
    input: Omit<Property, "createdAt" | "updatedAt">,
    session: ClientSession,
) => {
    const [property] = await PropertyModel.create([input], { session });
    return property;
};

export const findPropertyById = (propertyId: string, session?: ClientSession) => {
    const query = PropertyModel.findById(propertyId).lean();
    return session ? query.session(session) : query;
};

export const findSafeUserById = (userId: string) =>
    UserModel.findOne({
        _id: userId,
        // A global Platform Admin is not an Owner-directory entry.
        platformRole: { $ne: "platform_admin" },
    })
        .select("_id name email accountStatus platformRole createdAt updatedAt")
        .lean();

export const createOwnerMembership = async (
    input: Omit<PropertyMembership, "createdAt" | "updatedAt" | "role" | "tenantId">,
    session: ClientSession,
) => {
    const [membership] = await PropertyMembershipModel.create([{
        ...input,
        role: "owner",
        tenantId: null,
    }], { session });
    return membership;
};

export const findMembership = (userId: string, propertyId: string, session: ClientSession) =>
    PropertyMembershipModel.findOne({ userId, propertyId }).session(session).lean();

export const findOwnerMembershipsForUser = (userId: string, session?: ClientSession) => {
    const query = PropertyMembershipModel.find({ userId, role: "owner" })
        .select("_id userId propertyId role status grantedBy createdAt updatedAt")
        .lean();
    return session ? query.session(session) : query;
};

export const findOwnerMembershipsForProperties = (propertyIds: Types.ObjectId[]) =>
    PropertyMembershipModel.find({ propertyId: { $in: propertyIds }, role: "owner" })
        .select("_id userId propertyId status createdAt")
        .lean();

export const createOwnerOnboarding = async (
    input: Omit<OwnerOnboarding, "createdAt" | "updatedAt">,
    session: ClientSession,
) => {
    const [onboarding] = await OwnerOnboardingModel.create([input], { session });
    return onboarding;
};

export const findOwnerOnboardingByUserId = (userId: string, session?: ClientSession) => {
    const query = OwnerOnboardingModel.findOne({ userId }).lean();
    return session ? query.session(session) : query;
};

export const addOwnerMembershipId = (userId: string, membershipId: Types.ObjectId, session: ClientSession) =>
    OwnerOnboardingModel.findOneAndUpdate(
        { userId },
        { $addToSet: { membershipIds: membershipId } },
        { new: true, runValidators: true, session },
    ).lean();

export const createActivationInvitation = async (
    input: Omit<OwnerActivationInvitation, "createdAt" | "updatedAt">,
    session: ClientSession,
) => {
    const [invitation] = await OwnerActivationInvitationModel.create([input], { session });
    return invitation;
};

export const findUnconsumedInvitation = (userId: string, session: ClientSession) =>
    OwnerActivationInvitationModel.findOne({ userId, consumedAt: null }).session(session);

export const resetActivationInvitation = (
    invitationId: Types.ObjectId,
    input: { expiresAt: Date; failedAttempts: number; lastIssuedBy: Types.ObjectId },
    session: ClientSession,
) => OwnerActivationInvitationModel.findByIdAndUpdate(
    invitationId,
    { $set: input },
    { new: true, runValidators: true, session },
);

export const listOwnerOnboardings = () => OwnerOnboardingModel.find().sort({ createdAt: -1 }).lean();

export const findOwnerOnboardingsByUserIds = (userIds: Types.ObjectId[]) => OwnerOnboardingModel.find({
    userId: { $in: userIds },
}).lean();

export const listOwnerMemberships = () => PropertyMembershipModel.find({ role: "owner" })
    .select("_id userId propertyId status createdAt")
    .lean();

export const findUsersByIds = (userIds: Types.ObjectId[]) => UserModel.find({
    _id: { $in: userIds },
    platformRole: { $ne: "platform_admin" },
})
    .select("_id name email accountStatus platformRole createdAt updatedAt")
    .lean();

export const findMembershipsByUserIds = (userIds: Types.ObjectId[]) => PropertyMembershipModel.find({
    userId: { $in: userIds },
    role: "owner",
}).select("_id userId propertyId role status createdAt updatedAt").lean();

export const findMembershipsByIds = (membershipIds: Types.ObjectId[]) => PropertyMembershipModel.find({
    _id: { $in: membershipIds },
    role: "owner",
}).select("_id userId propertyId role status createdAt updatedAt").lean();

export const findPropertiesByIds = (propertyIds: Types.ObjectId[]) => PropertyModel.find({ _id: { $in: propertyIds } })
    .select("_id name address createdBy createdAt updatedAt")
    .lean();

/** Escape user-provided search text before using it in a regular expression. */
const escapeRegex = (value: string): string =>
    value.replace(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);

const buildOwnerDirectoryFilter = async (search: string) => {
    const [onboardingUserIds, membershipUserIds] = await Promise.all([
        OwnerOnboardingModel.distinct("userId"),
        PropertyMembershipModel.distinct("userId", { role: "owner" }),
    ]);
    const ids = new Map<string, Types.ObjectId>();
    for (const id of [...onboardingUserIds, ...membershipUserIds]) {
        ids.set(id.toString(), id);
    }

    const filter: QueryFilter<User> = {
        _id: { $in: [...ids.values()] },
        // Platform Admin privileges never qualify an account for the Owner directory.
        platformRole: { $ne: "platform_admin" },
    };

    if (search) {
        const escaped = escapeRegex(search);
        const expression = new RegExp(escaped, "i");
        filter.$or = [{ name: expression }, { email: expression }];
    }

    return filter;
};

export const findOwnerDirectoryUsers = async (
    search: string,
    skip: number,
    limit: number,
) => {
    const filter = await buildOwnerDirectoryFilter(search);
    return UserModel.find(filter)
        .select("_id name email accountStatus platformRole createdAt updatedAt")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

export const countOwnerDirectoryUsers = async (search: string) => {
    const filter = await buildOwnerDirectoryFilter(search);
    return UserModel.countDocuments(filter);
};

export const findOwnerProperties = async (userId: string) => {
    const memberships = await PropertyMembershipModel.find({ userId, role: "owner" })
        .select("_id propertyId status createdAt updatedAt")
        .lean();
    const propertyIds = memberships.map((membership) => membership.propertyId);
    const properties = propertyIds.length > 0
        ? await PropertyModel.find({ _id: { $in: propertyIds } }).select("_id name address createdAt updatedAt").lean()
        : [];
    const propertyById = new Map(properties.map((property) => [property._id.toString(), property]));

    return memberships.map((membership) => ({
        membershipId: membership._id.toString(),
        status: membership.status,
        createdAt: membership.createdAt,
        property: propertyById.get(membership.propertyId.toString()) ?? null,
    }));
};

const buildPropertyFilter = (search: string) => {
    const filter: QueryFilter<Property> = {};
    if (search) {
        const escaped = escapeRegex(search);
        const expression = new RegExp(escaped, "i");
        filter.$or = [{ name: expression }, { address: expression }];
    }
    return filter;
};

export const listProperties = (search: string, skip: number, limit: number) =>
    PropertyModel.find(buildPropertyFilter(search))
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();

export const countProperties = (search: string) =>
    PropertyModel.countDocuments(buildPropertyFilter(search));

export const findPropertyOwnerDirectory = async (propertyId: string) => {
    const memberships = await PropertyMembershipModel.find({ propertyId, role: "owner" })
        .select("_id userId status createdAt")
        .lean();
    const userIds = memberships.map((membership) => membership.userId);
    const users = userIds.length > 0 ? await UserModel.find({
        _id: { $in: userIds },
        platformRole: { $ne: "platform_admin" },
    })
        .select("_id name email accountStatus")
        .lean() : [];
    const userById = new Map(users.map((user) => [user._id.toString(), user]));

    return memberships.map((membership) => ({
        membershipId: membership._id.toString(),
        status: membership.status,
        user: userById.get(membership.userId.toString()) ?? null,
    }));
};
