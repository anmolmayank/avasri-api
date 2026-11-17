import { describe, expect, it } from "vitest";
import { ownerActivationSchema } from "../../validations/owner-activation.validation.js";

describe("ownerActivationSchema", () => {
    it("normalizes email and accepts a valid activation payload", () => {
        const result = ownerActivationSchema.safeParse({
            body: {
                email: "  OWNER@EXAMPLE.COM  ",
                temporaryPassword: "random-temporary-credential-123",
                newPassword: "A-Strong-Permanent-Password-2026",
            },
        });

        expect(result.success).toBe(true);
        if (result.success) expect(result.data.body.email).toBe("owner@example.com");
    });

    it("rejects a permanent password shorter than 12 characters", () => {
        const result = ownerActivationSchema.safeParse({
            body: {
                email: "owner@example.com",
                temporaryPassword: "temporary-value",
                newPassword: "TooShort1!",
            },
        });
        expect(result.success).toBe(false);
    });

    it("rejects a permanent password longer than bcrypt's 72-byte limit", () => {
        const result = ownerActivationSchema.safeParse({
            body: {
                email: "owner@example.com",
                temporaryPassword: "temporary-value",
                newPassword: "é".repeat(37),
            },
        });
        expect(result.success).toBe(false);
    });

    it("rejects unexpected fields", () => {
        const result = ownerActivationSchema.safeParse({
            body: {
                email: "owner@example.com",
                temporaryPassword: "temporary-value",
                newPassword: "A-Strong-Permanent-Password-2026",
                userId: "attacker-controlled-id",
            },
        });
        expect(result.success).toBe(false);
    });
});
