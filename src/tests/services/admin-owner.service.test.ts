import { beforeEach, describe, expect, it, vi } from "vitest";
import bcrypt from "bcrypt";
import mongoose, { Types, type ClientSession } from "mongoose";

import * as adminOwnerService from "../../services/admin-owner.service.js";
import * as adminOwnerRepository from "../../repositories/admin-owner.repository.js";

const adminId = new Types.ObjectId();
const ownerId = new Types.ObjectId();
const propertyId = new Types.ObjectId();

const activeUser = {
    _id: ownerId,
    name: "Rahul Sharma",
    email: "rahul@example.com",
    accountStatus: "active" as const,
    platformRole: null,
    authTokenVersion: 2,
};

/**
 * Ensure the transaction callback returned a value before a test inspects it.
 * This narrows the value's type without using a non-null assertion.
 */
function assertDefined<T>(
    value: T | undefined,
    operation: string,
): asserts value is T {
    if (value === undefined) {
        throw new Error(
            `${operation} completed without returning the expected result.`,
        );
    }
}

/**
 * Execute a transaction callback immediately without a live MongoDB server.
 * Repository calls are mocked per test, keeping these as isolated unit tests.
 */
const createSessionStub = (): ClientSession => {
    const session = {
        withTransaction: async (
            callback: () => Promise<unknown>,
        ) => callback(),
        endSession: async () => undefined,
    };

    return session as unknown as ClientSession;
};

const mockTransaction = () => {
    vi.spyOn(mongoose, "startSession")
        .mockResolvedValue(createSessionStub() as never);
};

describe("Admin Owner onboarding service", () => {
    beforeEach(() => {
        // Restore spies between tests so mocked implementations do not leak.
        vi.restoreAllMocks();
        mockTransaction();
    });

    it("creates a pending Owner without assigning a property", async () => {
        vi.spyOn(bcrypt, "hash")
            .mockResolvedValue("temporary-password-hash" as never);

        vi.spyOn(adminOwnerRepository, "findUserByEmail")
            .mockResolvedValue(null);

        vi.spyOn(adminOwnerRepository, "createUser")
            .mockResolvedValue({
                ...activeUser,
                accountStatus: "pending",
                password: "temporary-password-hash",
            } as never);

        const onboardingSpy = vi.spyOn(
            adminOwnerRepository,
            "createOwnerOnboarding",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const invitationSpy = vi.spyOn(
            adminOwnerRepository,
            "createActivationInvitation",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const result = await adminOwnerService.createOwner(
            {
                name: "Rahul Sharma",
                email: " RAHUL@example.com ",
            },
            adminId.toString(),
        );

        assertDefined(result, "createOwner");

        expect(result.owner.email).toBe("rahul@example.com");
        expect(result.owner.accountStatus).toBe("pending");
        expect(result.owner.platformRole).toBeNull();
        expect(result.onboarding.membershipIds).toEqual([]);
        expect(result.activation.temporaryPassword).toHaveLength(43);

        expect(onboardingSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                status: "pending_activation",
                membershipIds: [],
                activatedAt: null,
            }),
            expect.anything(),
        );

        expect(invitationSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                failedAttempts: 0,
                consumedAt: null,
                lastIssuedBy: adminId,
            }),
            expect.anything(),
        );
    });

    it("creates an Owner, Property and pending Owner membership together", async () => {
        vi.spyOn(bcrypt, "hash")
            .mockResolvedValue("temporary-password-hash" as never);

        vi.spyOn(adminOwnerRepository, "findUserByEmail")
            .mockResolvedValue(null);

        vi.spyOn(adminOwnerRepository, "createUser")
            .mockResolvedValue({
                ...activeUser,
                accountStatus: "pending",
                password: "temporary-password-hash",
            } as never);

        vi.spyOn(adminOwnerRepository, "createProperty")
            .mockResolvedValue({
                _id: propertyId,
                name: "Green Valley Residency",
                address: "Whitefield, Bengaluru",
                createdBy: adminId,
            } as never);

        const membershipSpy = vi.spyOn(
            adminOwnerRepository,
            "createOwnerMembership",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        // These two writes are part of the same transaction and must be mocked
        // to keep this unit test independent of the actual MongoDB connection.
        const onboardingSpy = vi.spyOn(
            adminOwnerRepository,
            "createOwnerOnboarding",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const invitationSpy = vi.spyOn(
            adminOwnerRepository,
            "createActivationInvitation",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const result = await adminOwnerService.createOwnerWithProperty(
            {
                name: "Rahul Sharma",
                email: "rahul@example.com",
            },
            {
                name: "Green Valley Residency",
                address: "Whitefield, Bengaluru",
            },
            adminId.toString(),
        );

        assertDefined(result, "createOwnerWithProperty");

        expect(result.owner.email).toBe("rahul@example.com");
        expect(result.owner.accountStatus).toBe("pending");
        expect(result.property?.name).toBe("Green Valley Residency");
        expect(result.membership).toMatchObject({
            role: "owner",
            status: "pending",
        });
        expect(result.onboarding.membershipIds).toHaveLength(1);
        expect(result.activation.required).toBe(true);

        expect(membershipSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: ownerId,
                propertyId,
                status: "pending",
                grantedBy: adminId,
            }),
            expect.anything(),
        );

        expect(onboardingSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: ownerId,
                status: "pending_activation",
                activatedAt: null,
                membershipIds: expect.arrayContaining([expect.any(Types.ObjectId)]),
            }),
            expect.anything(),
        );

        expect(invitationSpy).toHaveBeenCalledWith(
            expect.objectContaining({
                userId: ownerId,
                createdBy: adminId,
                lastIssuedBy: adminId,
                failedAttempts: 0,
                consumedAt: null,
            }),
            expect.anything(),
        );
    });

    it("rejects a duplicate email instead of replacing an existing password", async () => {
        vi.spyOn(bcrypt, "hash")
            .mockResolvedValue("temporary-password-hash" as never);

        vi.spyOn(adminOwnerRepository, "findUserByEmail")
            .mockResolvedValue(activeUser as never);

        const createUserSpy = vi.spyOn(
            adminOwnerRepository,
            "createUser",
        );

        await expect(
            adminOwnerService.createOwner(
                {
                    name: "Rahul Sharma",
                    email: "rahul@example.com",
                },
                adminId.toString(),
            ),
        ).rejects.toMatchObject({ statusCode: 409 });

        expect(createUserSpy).not.toHaveBeenCalled();
    });

    it("assigns an existing active account without changing its password", async () => {
        vi.spyOn(adminOwnerRepository, "findUserById")
            .mockResolvedValue(activeUser as never);

        vi.spyOn(adminOwnerRepository, "findPropertyById")
            .mockResolvedValue({
                _id: propertyId,
                name: "Green Valley Residency",
                address: "Bengaluru",
            } as never);

        vi.spyOn(adminOwnerRepository, "findMembership")
            .mockResolvedValue(null);

        vi.spyOn(adminOwnerRepository, "findOwnerOnboardingByUserId")
            .mockResolvedValue(null);

        vi.spyOn(adminOwnerRepository, "findOwnerMembershipsForUser")
            .mockResolvedValue([] as never);

        vi.spyOn(adminOwnerRepository, "createOwnerOnboarding")
            .mockResolvedValue({
                _id: new Types.ObjectId(),
            } as never);

        const membershipSpy = vi.spyOn(
            adminOwnerRepository,
            "createOwnerMembership",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const addMembershipSpy = vi.spyOn(
            adminOwnerRepository,
            "addOwnerMembershipId",
        ).mockResolvedValue({
            _id: new Types.ObjectId(),
        } as never);

        const passwordUpdateSpy = vi.spyOn(
            adminOwnerRepository,
            "updateTemporaryPassword",
        );

        const result = await adminOwnerService.assignOwnerToProperty(
            propertyId.toString(),
            ownerId.toString(),
            adminId.toString(),
        );

        assertDefined(result, "assignOwnerToProperty");

        expect(result.status).toBe("active");
        expect(membershipSpy).toHaveBeenCalledWith(
            expect.objectContaining({ status: "active" }),
            expect.anything(),
        );
        expect(addMembershipSpy).toHaveBeenCalled();
        expect(passwordUpdateSpy).not.toHaveBeenCalled();
    });

    it("rejects Platform Admin accounts from receiving Owner memberships", async () => {
        vi.spyOn(adminOwnerRepository, "findUserById")
            .mockResolvedValue({
                ...activeUser,
                platformRole: "platform_admin",
            } as never);

        vi.spyOn(adminOwnerRepository, "findPropertyById")
            .mockResolvedValue({
                _id: propertyId,
                name: "Green Valley Residency",
                address: "Bengaluru",
            } as never);

        vi.spyOn(adminOwnerRepository, "findMembership")
            .mockResolvedValue(null);

        const membershipSpy = vi.spyOn(
            adminOwnerRepository,
            "createOwnerMembership",
        );

        await expect(
            adminOwnerService.assignOwnerToProperty(
                propertyId.toString(),
                ownerId.toString(),
                adminId.toString(),
            ),
        ).rejects.toMatchObject({ statusCode: 409 });

        expect(membershipSpy).not.toHaveBeenCalled();
    });
});
