import { randomBytes } from "node:crypto";
import bcrypt from "bcrypt";
import mongoose, { Types, type ClientSession } from "mongoose";
import { authConfig } from "../constants/auth.js";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";
import * as adminOwnerRepository from "../repositories/admin-owner.repository.js";

const OWNER_INVITATION_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVATION_ATTEMPTS = 5;

interface OwnerInput {
    readonly name: string;
    readonly email: string;
}

interface PropertyInput {
    readonly name: string;
    readonly address?: string;
}

interface PaginationInput {
    readonly page: number;
    readonly limit: number;
    readonly search?: string;
}

interface SafeOwner {
    readonly id: string;
    readonly name: string;
    readonly email: string;
    readonly accountStatus: string;
    readonly platformRole: string | null;
}

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

/** Generate a high-entropy one-time credential; it is returned only after commit. */
const generateTemporaryPassword = (): string => randomBytes(32).toString("base64url");

interface GeneratedActivationCredential {
    readonly temporaryPassword: string;
    readonly passwordHash: string;
    readonly expiresAt: Date;
}

/** Generate and hash credentials before a retryable MongoDB transaction begins. */
const createActivationCredential = async (): Promise<GeneratedActivationCredential> => {
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(
        temporaryPassword,
        authConfig.PASSWORD_SALT_ROUNDS,
    );
    return {
        temporaryPassword,
        passwordHash,
        expiresAt: new Date(Date.now() + OWNER_INVITATION_TTL_MS),
    };
};

const toSafeOwner = (user: {
    _id: Types.ObjectId;
    name: string;
    email: string;
    accountStatus: string;
    platformRole?: string | null;
}): SafeOwner => ({
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    accountStatus: user.accountStatus,
    platformRole: user.platformRole ?? null,
});

const isDuplicateKeyError = (error: unknown): boolean =>
    typeof error === "object" && error !== null && "code" in error && error.code === 11000;

/**
 * Execute a complete onboarding operation atomically.
 * MongoDB must run as a replica set or sharded cluster for transactions.
 */
const withTransaction = async <T>(work: (session: ClientSession) => Promise<T>): Promise<T> => {
    const session = await mongoose.startSession();
    try {
        // Mongoose's transaction helper can return undefined when no callback
        // result is produced. Our onboarding callbacks must return a result,
        // so fail explicitly rather than leaking an optional result to callers.
        const result = await session.withTransaction(() => work(session));
        if (result === undefined) {
            throw new ApiError(
                httpStatus.INTERNAL_SERVER_ERROR,
                "The onboarding transaction completed without returning a result.",
            );
        }
        return result;
    } finally {
        await session.endSession();
    }
};

const throwIfDuplicate = (error: unknown, message: string): never => {
    if (isDuplicateKeyError(error)) {
        throw new ApiError(httpStatus.CONFLICT, message);
    }
    throw error;
};

interface CreatedOwnerResult {
    readonly owner: SafeOwner;
    readonly onboarding: { readonly status: "pending_activation"; readonly membershipIds: string[] };
    readonly property?: { readonly id: string; readonly name: string; readonly address: string };
    readonly membership?: { readonly id: string; readonly role: "owner"; readonly status: "pending" };
    readonly activation: {
        readonly required: true;
        readonly temporaryPassword: string;
        readonly expiresAt: Date;
    };
}

const createNewOwnerRecords = async (
    ownerInput: OwnerInput,
    actorId: string,
    session: ClientSession,
    credential: GeneratedActivationCredential,
    initialProperty?: PropertyInput,
): Promise<CreatedOwnerResult> => {
    const email = normalizeEmail(ownerInput.email);

    const existingUser = await adminOwnerRepository.findUserByEmail(email, session);
    if (existingUser) {
        throw new ApiError(
            httpStatus.CONFLICT,
            "An account already exists with this email. Assign the existing account to a property instead.",
        );
    }

    const user = await adminOwnerRepository.createUser({
        name: ownerInput.name.trim(),
        email,
        password: credential.passwordHash,
        accountStatus: "pending",
        platformRole: null,
        authTokenVersion: 0,
    }, session);

    let propertyResult: CreatedOwnerResult["property"];
    let membershipResult: CreatedOwnerResult["membership"];
    const membershipIds: Types.ObjectId[] = [];

    if (initialProperty) {
        const property = await adminOwnerRepository.createProperty({
            name: initialProperty.name.trim(),
            address: initialProperty.address?.trim() ?? "",
            createdBy: new Types.ObjectId(actorId),
        }, session);

        const membership = await adminOwnerRepository.createOwnerMembership({
            userId: user._id,
            propertyId: property._id,
            status: "pending",
            grantedBy: new Types.ObjectId(actorId),
        }, session);

        membershipIds.push(membership._id);
        propertyResult = {
            id: property._id.toString(),
            name: property.name,
            address: property.address,
        };
        membershipResult = {
            id: membership._id.toString(),
            role: "owner",
            status: "pending",
        };
    }

    await adminOwnerRepository.createOwnerOnboarding({
        userId: user._id,
        createdBy: new Types.ObjectId(actorId),
        status: "pending_activation",
        membershipIds,
        activatedAt: null,
    }, session);

    await adminOwnerRepository.createActivationInvitation({
        userId: user._id,
        createdBy: new Types.ObjectId(actorId),
        lastIssuedBy: new Types.ObjectId(actorId),
        expiresAt: credential.expiresAt,
        failedAttempts: 0,
        consumedAt: null,
    }, session);

    return {
        owner: toSafeOwner(user),
        onboarding: {
            status: "pending_activation",
            membershipIds: membershipIds.map((id) => id.toString()),
        },
        ...(propertyResult ? { property: propertyResult } : {}),
        ...(membershipResult ? { membership: membershipResult } : {}),
        activation: {
            required: true,
            temporaryPassword: credential.temporaryPassword,
            expiresAt: credential.expiresAt,
        },
    };
};

/** Create an Owner identity without creating a property. */
export const createOwner = async (owner: OwnerInput, actorId: string) => {
    const credential = await createActivationCredential();
    try {
        return await withTransaction((session) => createNewOwnerRecords(owner, actorId, session, credential));
    } catch (error) {
        throwIfDuplicate(error, "An account or onboarding record already exists for this email.");
    }
};

/** Create a pending Owner, first Property and pending Owner membership atomically. */
export const createOwnerWithProperty = async (
    owner: OwnerInput,
    property: PropertyInput,
    actorId: string,
) => {
    const credential = await createActivationCredential();
    try {
        return await withTransaction((session) =>
            createNewOwnerRecords(owner, actorId, session, credential, property),
        );
    } catch (error) {
        throwIfDuplicate(error, "An account, property membership or onboarding record conflicts with this request.");
    }
};

interface ExistingOwnerAccess {
    readonly membershipStatus: "active" | "pending";
    readonly onboardingStatus: "active" | "pending_activation";
}

/**
 * Resolve whether an existing account can receive another Owner membership.
 * Active ordinary accounts can be explicitly onboarded as Owners by a Platform Admin.
 * Pending accounts are accepted only when they already have an unexpired Owner invitation.
 */
const ensureOwnerOnboarding = async (
    user: {
        _id: Types.ObjectId;
        accountStatus: "pending" | "active" | "disabled";
        platformRole?: string | null;
    },
    actorId: string,
    session: ClientSession,
): Promise<ExistingOwnerAccess> => {
    if (user.platformRole === "platform_admin") {
        throw new ApiError(
            httpStatus.CONFLICT,
            "A Platform Admin account cannot be assigned as an Owner through this workflow.",
        );
    }

    if (user.accountStatus === "disabled") {
        throw new ApiError(httpStatus.CONFLICT, "A disabled account cannot receive an Owner membership.");
    }

    const onboarding = await adminOwnerRepository.findOwnerOnboardingByUserId(
        user._id.toString(),
        session,
    );

    if (user.accountStatus === "active") {
        if (onboarding?.status !== undefined && onboarding.status !== "active") {
            throw new ApiError(
                httpStatus.CONFLICT,
                "The account and Owner onboarding states are inconsistent. Review the onboarding record before assigning another property.",
            );
        }

        if (!onboarding) {
            // Include legacy Owner memberships created before OwnerOnboarding existed.
            const existingMemberships = await adminOwnerRepository.findOwnerMembershipsForUser(
                user._id.toString(),
                session,
            );
            await adminOwnerRepository.createOwnerOnboarding({
                userId: user._id,
                createdBy: new Types.ObjectId(actorId),
                status: "active",
                membershipIds: existingMemberships.map((membership) => membership._id),
                activatedAt: new Date(),
            }, session);
        }

        return { membershipStatus: "active", onboardingStatus: "active" };
    }

    if (onboarding?.status !== "pending_activation") {
        throw new ApiError(
            httpStatus.CONFLICT,
            "This pending account has not been onboarded as an Owner. Create an Owner invitation first.",
        );
    }

    const invitation = await adminOwnerRepository.findUnconsumedInvitation(
        user._id.toString(),
        session,
    );

    if (!invitation || invitation.expiresAt.getTime() <= Date.now()) {
        throw new ApiError(
            httpStatus.CONFLICT,
            "The Owner activation credential has expired. Reissue the temporary credential before assigning a property.",
        );
    }

    if (invitation.failedAttempts >= MAX_ACTIVATION_ATTEMPTS) {
        throw new ApiError(
            httpStatus.CONFLICT,
            "The Owner activation invitation is locked. Reissue the temporary credential before continuing.",
        );
    }

    return { membershipStatus: "pending", onboardingStatus: "pending_activation" };
};

const createMembershipForExistingOwner = async (
    input: { userId: string; propertyId: string; actorId: string },
    session: ClientSession,
) => {
    const user = await adminOwnerRepository.findUserById(input.userId, session);
    if (!user) throw new ApiError(httpStatus.NOT_FOUND, "Owner account was not found.");

    const property = await adminOwnerRepository.findPropertyById(input.propertyId, session);
    if (!property) throw new ApiError(httpStatus.NOT_FOUND, "Property was not found.");

    const existingMembership = await adminOwnerRepository.findMembership(
        input.userId,
        input.propertyId,
        session,
    );
    if (existingMembership) {
        throw new ApiError(
            httpStatus.CONFLICT,
            "This user already has a membership for the selected property. Existing memberships must be reviewed or reactivated explicitly.",
        );
    }

    const access = await ensureOwnerOnboarding(user, input.actorId, session);
    const membership = await adminOwnerRepository.createOwnerMembership({
        userId: new Types.ObjectId(input.userId),
        propertyId: new Types.ObjectId(input.propertyId),
        status: access.membershipStatus,
        grantedBy: new Types.ObjectId(input.actorId),
    }, session);

    const onboarding = await adminOwnerRepository.addOwnerMembershipId(
        input.userId,
        membership._id,
        session,
    );

    if (!onboarding) {
        throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Owner onboarding could not be updated.");
    }

    return {
        ownerId: input.userId,
        propertyId: input.propertyId,
        membershipId: membership._id.toString(),
        role: "owner" as const,
        status: access.membershipStatus,
        onboardingStatus: access.onboardingStatus,
    };
};

/** Create a new property and assign an existing active or invited Owner in one transaction. */
export const createPropertyForOwner = async (
    input: PropertyInput & { readonly ownerId: string },
    actorId: string,
) => {
    try {
        return await withTransaction(async (session) => {
            const user = await adminOwnerRepository.findUserById(input.ownerId, session);
            if (!user) throw new ApiError(httpStatus.NOT_FOUND, "Owner account was not found.");

            const access = await ensureOwnerOnboarding(user, actorId, session);
            const property = await adminOwnerRepository.createProperty({
                name: input.name.trim(),
                address: input.address?.trim() ?? "",
                createdBy: new Types.ObjectId(actorId),
            }, session);

            const membership = await adminOwnerRepository.createOwnerMembership({
                userId: new Types.ObjectId(input.ownerId),
                propertyId: property._id,
                status: access.membershipStatus,
                grantedBy: new Types.ObjectId(actorId),
            }, session);

            const onboarding = await adminOwnerRepository.addOwnerMembershipId(
                input.ownerId,
                membership._id,
                session,
            );
            if (!onboarding) {
                throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Owner onboarding could not be updated.");
            }

            return {
                property: {
                    id: property._id.toString(),
                    name: property.name,
                    address: property.address,
                },
                owner: toSafeOwner(user),
                membership: {
                    id: membership._id.toString(),
                    role: "owner" as const,
                    status: access.membershipStatus,
                },
            };
        });
    } catch (error) {
        throwIfDuplicate(error, "A duplicate property membership or onboarding record prevented this operation.");
    }
};

/** Assign an existing Owner or existing active account to another existing property. */
export const assignOwnerToProperty = async (
    propertyId: string,
    ownerId: string,
    actorId: string,
) => {
    try {
        return await withTransaction((session) => createMembershipForExistingOwner({
            userId: ownerId,
            propertyId,
            actorId,
        }, session));
    } catch (error) {
        throwIfDuplicate(error, "This Owner already has a membership for the selected property.");
    }
};

/** Reissue the one-time temporary password for an Owner who has not activated yet. */
export const reissueOwnerActivationCredential = async (ownerId: string, actorId: string) => {
    const temporaryPassword = generateTemporaryPassword();
    const passwordHash = await bcrypt.hash(
        temporaryPassword,
        authConfig.PASSWORD_SALT_ROUNDS,
    );
    const expiresAt = new Date(Date.now() + OWNER_INVITATION_TTL_MS);

    try {
        return await withTransaction(async (session) => {
            const user = await adminOwnerRepository.findUserById(ownerId, session);
            if (!user) throw new ApiError(httpStatus.NOT_FOUND, "Owner account was not found.");
            if (user.platformRole === "platform_admin") {
                throw new ApiError(httpStatus.CONFLICT, "Platform Admin credentials cannot be reissued through Owner onboarding.");
            }
            if (user.accountStatus !== "pending") {
                throw new ApiError(httpStatus.CONFLICT, "Only an Owner who has not activated their account can receive a temporary credential.");
            }

            const onboarding = await adminOwnerRepository.findOwnerOnboardingByUserId(ownerId, session);
            if (onboarding?.status !== "pending_activation") {
                throw new ApiError(httpStatus.CONFLICT, "This account has no pending Owner onboarding invitation.");
            }

            const updatedUser = await adminOwnerRepository.updateTemporaryPassword(
                ownerId,
                passwordHash,
                session,
            );
            if (!updatedUser) {
                throw new ApiError(httpStatus.NOT_FOUND, "Owner account was not found.");
            }

            const invitation = await adminOwnerRepository.findUnconsumedInvitation(ownerId, session);
            if (invitation) {
                const updatedInvitation = await adminOwnerRepository.resetActivationInvitation(
                    invitation._id,
                    { expiresAt, failedAttempts: 0, lastIssuedBy: new Types.ObjectId(actorId) },
                    session,
                );
                if (!updatedInvitation) {
                    throw new ApiError(
                        httpStatus.CONFLICT,
                        "The activation invitation changed during reissue. Please retry the operation.",
                    );
                }
            } else {
                await adminOwnerRepository.createActivationInvitation({
                    userId: new Types.ObjectId(ownerId),
                    createdBy: new Types.ObjectId(actorId),
                    lastIssuedBy: new Types.ObjectId(actorId),
                    expiresAt,
                    failedAttempts: 0,
                    consumedAt: null,
                }, session);
            }

            return {
                owner: toSafeOwner(updatedUser),
                activation: {
                    required: true as const,
                    temporaryPassword,
                    expiresAt,
                },
            };
        });
    } catch (error) {
        throwIfDuplicate(error, "An active Owner activation invitation already exists.");
    }
};

/** Paginated Owner directory; includes legacy Owners who predate OwnerOnboarding. */
export const listOwners = async (input: PaginationInput) => {
    const page = input.page;
    const limit = input.limit;
    const search = input.search?.trim() ?? "";
    const skip = (page - 1) * limit;

    const [users, total] = await Promise.all([
        adminOwnerRepository.findOwnerDirectoryUsers(search, skip, limit),
        adminOwnerRepository.countOwnerDirectoryUsers(search),
    ]);

    const userIds = users.map((user) => user._id);
    const [memberships, onboardings] = await Promise.all([
        userIds.length > 0 ? adminOwnerRepository.findMembershipsByUserIds(userIds) : Promise.resolve([]),
        adminOwnerRepository.findOwnerOnboardingsByUserIds(userIds),
    ]);
    const onboardingByUser = new Map(onboardings.map((item) => [item.userId.toString(), item]));
    const propertyIds = [...new Map(memberships.map((item) => [item.propertyId.toString(), item.propertyId])).values()];
    const properties = propertyIds.length > 0
        ? await adminOwnerRepository.findPropertiesByIds(propertyIds)
        : [];
    const propertyById = new Map(properties.map((property) => [property._id.toString(), property]));
    const membershipsByUser = new Map<string, typeof memberships>();

    for (const membership of memberships) {
        const userId = membership.userId.toString();
        const current = membershipsByUser.get(userId) ?? [];
        current.push(membership);
        membershipsByUser.set(userId, current);
    }

    return {
        items: users.map((user) => {
            const ownerMemberships = membershipsByUser.get(user._id.toString()) ?? [];
            const onboarding = onboardingByUser.get(user._id.toString());
            return {
                owner: toSafeOwner(user),
                onboardingStatus: onboarding?.status ?? (user.accountStatus === "active" ? "active" : "pending_activation"),
                properties: ownerMemberships.map((membership) => ({
                    membershipId: membership._id.toString(),
                    status: membership.status,
                    property: propertyById.get(membership.propertyId.toString()) ?? null,
                })),
                createdAt: onboarding?.createdAt ?? user.createdAt,
            };
        }),
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };
};

/** Return one Owner and the properties where that account has Owner memberships. */
export const getOwnerDetails = async (ownerId: string) => {
    const user = await adminOwnerRepository.findSafeUserById(ownerId);
    if (!user) throw new ApiError(httpStatus.NOT_FOUND, "Owner account was not found.");

    const [properties, onboarding] = await Promise.all([
        adminOwnerRepository.findOwnerProperties(ownerId),
        adminOwnerRepository.findOwnerOnboardingByUserId(ownerId),
    ]);

    if (!onboarding && properties.length === 0) {
        throw new ApiError(httpStatus.NOT_FOUND, "No Owner onboarding or Owner property memberships were found for this account.");
    }

    return {
        owner: toSafeOwner(user),
        onboardingStatus: onboarding?.status ?? (user.accountStatus === "active" ? "active" : "pending_activation"),
        properties,
        createdAt: onboarding?.createdAt ?? user.createdAt,
        updatedAt: onboarding?.updatedAt ?? user.updatedAt,
    };
};

/** Paginated platform-wide property directory and its Owner memberships. */
export const listAdminProperties = async (input: PaginationInput) => {
    const page = input.page;
    const limit = input.limit;
    const search = input.search?.trim() ?? "";
    const skip = (page - 1) * limit;

    const [properties, total] = await Promise.all([
        adminOwnerRepository.listProperties(search, skip, limit),
        adminOwnerRepository.countProperties(search),
    ]);
    const propertyIds = properties.map((property) => property._id);
    const memberships = propertyIds.length > 0
        ? await adminOwnerRepository.findOwnerMembershipsForProperties(propertyIds)
        : [];
    const userIds = [...new Map(memberships.map((membership) => [membership.userId.toString(), membership.userId])).values()];
    const users = userIds.length > 0 ? await adminOwnerRepository.findUsersByIds(userIds) : [];
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    const ownersByProperty = new Map<string, typeof memberships>();

    for (const membership of memberships) {
        const propertyId = membership.propertyId.toString();
        const current = ownersByProperty.get(propertyId) ?? [];
        current.push(membership);
        ownersByProperty.set(propertyId, current);
    }

    return {
        items: properties.map((property) => ({
            property,
            owners: (ownersByProperty.get(property._id.toString()) ?? []).map((membership) => ({
                membershipId: membership._id.toString(),
                status: membership.status,
                owner: userById.get(membership.userId.toString()) ?? null,
            })),
        })),
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
    };
};

/** Return a property with its Owner memberships and safe Owner account metadata. */
export const getAdminPropertyDetails = async (propertyId: string) => {
    const property = await adminOwnerRepository.findPropertyById(propertyId);
    if (!property) throw new ApiError(httpStatus.NOT_FOUND, "Property was not found.");

    const owners = await adminOwnerRepository.findPropertyOwnerDirectory(propertyId);
    return { property, owners };
};
