import "express";
import type { AccountStatus } from "../models/user.model.js";
import type { MembershipStatus, PropertyRole } from "../models/property-membership.model.js";

interface AuthenticatedUser {
    _id: { toString(): string } | string;
    name: string;
    email: string;
    accountStatus: AccountStatus;
}

interface PropertyAccessContext {
    membershipId: string;
    propertyId: string;
    role: PropertyRole;
    status: MembershipStatus;
    tenantId: string | null;
}

declare global {
    namespace Express {
        interface Request {
            validated: { body?: unknown; params?: unknown; query?: unknown };
            user?: AuthenticatedUser;
            propertyContext?: PropertyAccessContext;
        }
    }
}

export {};
