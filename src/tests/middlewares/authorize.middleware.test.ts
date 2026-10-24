import { describe, expect, it, vi } from "vitest";
import type { NextFunction, Request, Response } from "express";
import authorizeOwner from "../../middlewares/authorize.middleware.js";
import authorizeTenant from "../../middlewares/authorize-tenant.middleware.js";

const makeRequest = (role?: "owner" | "tenant", tenantId: string | null = null): Request => ({
    user: role ? { _id: { toString: () => "user-id" }, name: "Test", email: "test@example.com", accountStatus: "active" } : undefined,
    propertyContext: role ? { membershipId: "membership-id", propertyId: "property-id", role, status: "active", tenantId } : undefined,
}) as Request;
const response = {} as Response;
const makeNext = () => vi.fn<(error?: unknown) => void>();
const asNext = (next: ReturnType<typeof makeNext>) => next as unknown as NextFunction;
const statusCode = (error: unknown) => typeof error === "object" && error !== null && "statusCode" in error ? Number((error as { statusCode: unknown }).statusCode) : undefined;

describe("Property-membership authorization", () => {
    it("rejects unauthenticated requests", () => {
        const next = makeNext();
        authorizeOwner(makeRequest(), response, asNext(next));
        expect(statusCode(next.mock.calls[0]?.[0])).toBe(401);
    });
    it("rejects tenants from owner routes", () => {
        const next = makeNext();
        authorizeOwner(makeRequest("tenant", "tenant-id"), response, asNext(next));
        expect(statusCode(next.mock.calls[0]?.[0])).toBe(403);
    });
    it("allows owners on routes after the property context has been resolved", () => {
        const next = makeNext();
        authorizeOwner(makeRequest("owner"), response, asNext(next));
        expect(next).toHaveBeenCalledWith();
    });
    it("requires a tenant membership linked to a tenant record", () => {
        const next = makeNext();
        authorizeTenant(makeRequest("tenant", null), response, asNext(next));
        expect(statusCode(next.mock.calls[0]?.[0])).toBe(403);
    });
    it("allows a linked tenant membership to use tenant routes", () => {
        const next = makeNext();
        authorizeTenant(makeRequest("tenant", "tenant-id"), response, asNext(next));
        expect(next).toHaveBeenCalledWith();
    });
});
