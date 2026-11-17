import bcrypt from "bcrypt";
import ApiError from "../utils/ApiError.js";
import { generateAccessToken } from "../utils/jwt.js";
import { httpStatus } from "../constants/httpStatus.js";
import * as userRepository from "../repositories/user.repository.js";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import * as propertyRepository from "../repositories/property.repository.js";

export const getIdentityWithMemberships = async (userId: string) => {
    const user = await userRepository.findById(userId);
    if (!user) throw new ApiError(httpStatus.UNAUTHORIZED, "User no longer exists.");
    const memberships = await membershipRepository.findMembershipsForUser(userId);
    const properties = await propertyRepository.findPropertiesByIds(memberships.map((m) => m.propertyId.toString()));
    const propertyById = new Map<string, (typeof properties)[number]>();
    for (const property of properties) propertyById.set(property._id.toString(), property);

    return {
        _id: user._id.toString(),
        name: user.name,
        email: user.email,
        accountStatus: user.accountStatus,
        platformRole: user.platformRole ?? null,
        memberships: memberships.map((membership) => {
            const property = propertyById.get(membership.propertyId.toString());
            return {
                membershipId: membership._id.toString(),
                propertyId: membership.propertyId.toString(),
                propertyName: property?.name ?? "Property",
                role: membership.role,
                status: membership.status,
                tenantId: membership.tenantId ? membership.tenantId.toString() : null,
            };
        }),
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
    };
};

/** Authenticate an identity, then return that identity's property memberships. */
export const login = async (loginData: { email: string; password: string }) => {
    const user = await userRepository.findByEmailWithPassword(loginData.email);
    if (!user) throw new ApiError(httpStatus.UNAUTHORIZED, "Invalid email or password.");

    const isPasswordValid = await bcrypt.compare(loginData.password, user.password);
    if (!isPasswordValid) throw new ApiError(httpStatus.UNAUTHORIZED, "Invalid email or password.");
    if (user.accountStatus === "disabled") {
        throw new ApiError(httpStatus.FORBIDDEN, "This account has been disabled. Contact the property administrator.");
    }

    const identity = await getIdentityWithMemberships(user._id.toString());
    return {
        user: identity,
        accessToken: generateAccessToken(identity._id, user.authTokenVersion ?? 0),
    };
};
