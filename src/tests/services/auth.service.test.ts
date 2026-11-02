import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import { Types } from "mongoose";
import * as authService from "../../services/auth.service.js";
import * as userRepository from "../../repositories/user.repository.js";
import * as membershipRepository from "../../repositories/property-membership.repository.js";
import * as propertyRepository from "../../repositories/property.repository.js";
import * as jwtUtils from "../../utils/jwt.js";

describe("Authentication service with property memberships", () => {
    beforeEach(() => vi.restoreAllMocks());

    it("authenticates by persisted identity and returns memberships without a global role", async () => {
        const id = new Types.ObjectId();
        const user = { _id: id, name: "Alex Owner", email: "alex@example.com", accountStatus: "active", password: "hashed", createdAt: new Date(), updatedAt: new Date() } as any;
        const propertyId = new Types.ObjectId();
        const membershipId = new Types.ObjectId();
        vi.spyOn(userRepository, "findByEmailWithPassword").mockResolvedValue(user);
        vi.spyOn(userRepository, "findById").mockResolvedValue({ ...user, password: undefined } as any);
        vi.spyOn(membershipRepository, "findMembershipsForUser").mockResolvedValue([{
            _id: membershipId, userId: id, propertyId, role: "owner", status: "active", tenantId: null, grantedBy: id,
            createdAt: new Date(), updatedAt: new Date(),
        }] as any);
        vi.spyOn(propertyRepository, "findPropertiesByIds").mockResolvedValue([{ _id: propertyId, name: "Pine Residency", address: "", createdBy: id, createdAt: new Date(), updatedAt: new Date() }] as any);
        vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);
        const tokenSpy = vi.spyOn(jwtUtils, "generateAccessToken").mockReturnValue("test-token");

        const result = await authService.login({ email: "alex@example.com", password: "correct-password" });
        expect(result.accessToken).toBe("test-token");
        expect(result.user).not.toHaveProperty("password");
        expect(result.user).not.toHaveProperty("role");
        expect(result.user.memberships).toEqual([expect.objectContaining({ propertyId: propertyId.toString(), propertyName: "Pine Residency", role: "owner" })]);
        expect(tokenSpy).toHaveBeenCalledWith(id.toString(), 0);
    });

    it("allows a pending identity to authenticate without granting a role or property membership", async () => {
        const id = new Types.ObjectId();
        const user = { _id: id, name: "New User", email: "new@example.com", accountStatus: "pending", password: "hashed", createdAt: new Date(), updatedAt: new Date() } as any;
        vi.spyOn(userRepository, "findByEmailWithPassword").mockResolvedValue(user);
        vi.spyOn(userRepository, "findById").mockResolvedValue({ ...user, password: undefined } as any);
        vi.spyOn(membershipRepository, "findMembershipsForUser").mockResolvedValue([] as any);
        vi.spyOn(propertyRepository, "findPropertiesByIds").mockResolvedValue([] as any);
        vi.spyOn(bcrypt, "compare").mockResolvedValue(true as never);
        vi.spyOn(jwtUtils, "generateAccessToken").mockReturnValue("pending-token");

        const result = await authService.login({ email: "new@example.com", password: "correct-password" });
        expect(result.user.accountStatus).toBe("pending");
        expect(result.user.memberships).toEqual([]);
        expect(result.user).not.toHaveProperty("role");
    });

    it("rejects unknown identities before verifying a password", async () => {
        vi.spyOn(userRepository, "findByEmailWithPassword").mockResolvedValue(null);
        const compareSpy = vi.spyOn(bcrypt, "compare");
        await expect(authService.login({ email: "unknown@example.com", password: "x" })).rejects.toThrow("Invalid email or password.");
        expect(compareSpy).not.toHaveBeenCalled();
    });
});
