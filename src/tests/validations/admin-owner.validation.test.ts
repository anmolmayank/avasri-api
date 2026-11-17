import { describe, expect, it } from "vitest";
import {
    assignOwnerToPropertySchema,
    createAdminOwnerSchema,
    createOwnerWithPropertySchema,
    createPropertyForOwnerSchema,
    listAdminOwnersSchema,
} from "../../validations/admin-owner.validation.js";

const validObjectId = "6adc781ea8b711a1b20f2306";

describe("Admin Owner onboarding validation", () => {
    it("normalizes a valid Owner email", () => {
        const result = createAdminOwnerSchema.safeParse({
            body: {
                name: "  Rahul Sharma  ",
                email: "  RAHUL@example.com  ",
            },
        });

        expect(result.success).toBe(true);

        if (result.success) {
            expect(result.data.body.name).toBe("Rahul Sharma");
            expect(result.data.body.email).toBe("rahul@example.com");
        }
    });

    it("rejects privileged fields in Owner creation input", () => {
        const result = createAdminOwnerSchema.safeParse({
            body: {
                name: "Rahul Sharma",
                email: "rahul@example.com",
                platformRole: "platform_admin",
                accountStatus: "active",
            },
        });

        expect(result.success).toBe(false);
    });

    it("accepts the combined Owner and Property onboarding contract", () => {
        const result = createOwnerWithPropertySchema.safeParse({
            body: {
                owner: {
                    name: "Rahul Sharma",
                    email: "rahul@example.com",
                },
                property: {
                    name: "Green Valley Residency",
                    address: "Whitefield, Bengaluru",
                },
            },
        });

        expect(result.success).toBe(true);
    });

    it("rejects an invalid Owner ID when creating a property", () => {
        const result = createPropertyForOwnerSchema.safeParse({
            body: {
                ownerId: "not-an-object-id",
                name: "Green Valley Residency",
            },
        });

        expect(result.success).toBe(false);
    });

    it("accepts assigning an existing Owner to a property", () => {
        const result = assignOwnerToPropertySchema.safeParse({
            params: { propertyId: validObjectId },
            body: { ownerId: validObjectId },
        });

        expect(result.success).toBe(true);
    });

    it("applies safe defaults to Owner directory pagination", () => {
        const result = listAdminOwnersSchema.safeParse({ query: {} });

        expect(result.success).toBe(true);

        if (result.success) {
            expect(result.data.query).toEqual({
                page: 1,
                limit: 20,
                search: "",
            });
        }
    });
});
