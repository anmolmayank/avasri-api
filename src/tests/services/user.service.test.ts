import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import * as userRepository from "../../repositories/user.repository.js";
import * as membershipRepository from "../../repositories/property-membership.repository.js";
import * as userService from "../../services/user.service.js";
import { mockUser } from "../fixtures/user.fixture.js";

describe("User service", () => {
    beforeEach(() => vi.restoreAllMocks());

    it("creates a pending identity and never stores a public role or tenant link", async () => {
        vi.spyOn(userRepository, "findByEmail").mockResolvedValue(null);
        vi.spyOn(bcrypt, "hash").mockResolvedValue("hashed-password" as never);
        const createSpy = vi.spyOn(userRepository, "create").mockResolvedValue({
            ...mockUser, accountStatus: "pending", password: "hashed-password",
        } as any);

        const result = await userService.createUser({ name: "New Tenant", email: "New@Example.com", password: "Password@123" });
        expect(createSpy).toHaveBeenCalledWith(expect.objectContaining({
            name: "New Tenant", email: "new@example.com", password: "hashed-password", accountStatus: "pending",
        }));
        expect(result.accountStatus).toBe("pending");
        expect(result).not.toHaveProperty("role");
        expect(result).not.toHaveProperty("tenantId");
        expect(result).not.toHaveProperty("password");
    });

    it("requires a membership in the selected property to return another user's details", async () => {
        vi.spyOn(membershipRepository, "findMembership").mockResolvedValue(null);
        await expect(userService.getUserById("user-id", "property-id")).rejects.toThrow("User is not a member of this property.");
    });
});
