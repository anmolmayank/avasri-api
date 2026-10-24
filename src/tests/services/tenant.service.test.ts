import { beforeEach, describe, expect, it, vi } from "vitest";
import * as tenantRepository from "../../repositories/tenant.repository.js";
import * as membershipRepository from "../../repositories/property-membership.repository.js";
import * as tenantService from "../../services/tenant.service.js";

const tenantRecord = {
    _id: "tenant-1",
    propertyId: "property-1",
    tenantName: "Asha Kumar",
    apartmentNumber: "A-101",
    monthlyRent: 25000,
    rentalAgreement: null,
};

describe("Tenant service property isolation", () => {
    beforeEach(() => vi.restoreAllMocks());

    it("passes propertyId through when listing tenants", async () => {
        const listSpy = vi.spyOn(tenantRepository, "findAllTenants").mockResolvedValue([tenantRecord] as any);
        const result = await tenantService.getAllTenants("property-1");
        expect(listSpy).toHaveBeenCalledWith("property-1");
        expect(result).toHaveLength(1);
    });

    it("updates only a tenant record belonging to the selected property", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue(tenantRecord as any);
        const updateSpy = vi.spyOn(tenantRepository, "updateTenantById").mockResolvedValue({ ...tenantRecord, monthlyRent: 28000 } as any);
        const result = await tenantService.updateTenant("tenant-1", "property-1", { monthlyRent: 28000 });
        expect(tenantRepository.findTenantById).toHaveBeenCalledWith("tenant-1", "property-1");
        expect(updateSpy).toHaveBeenCalledWith("tenant-1", "property-1", { monthlyRent: 28000 });
        expect(result?.monthlyRent).toBe(28000);
    });

    it("rejects a cross-property tenant ID before updating it", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue(null);
        const updateSpy = vi.spyOn(tenantRepository, "updateTenantById");
        await expect(tenantService.updateTenant("tenant-1", "property-2", { monthlyRent: 28000 })).rejects.toThrow("Tenant not found in the selected property.");
        expect(updateSpy).not.toHaveBeenCalled();
    });

    it("unlinks only this property's membership when the tenant record is deleted", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue(tenantRecord as any);
        vi.spyOn(tenantRepository, "deleteTenantById").mockResolvedValue(tenantRecord as any);
        const unlinkSpy = vi.spyOn(membershipRepository, "unlinkTenant").mockResolvedValue({ acknowledged: true, matchedCount: 1, modifiedCount: 1 } as any);
        const result = await tenantService.deleteTenant("tenant-1", "property-1");
        expect(unlinkSpy).toHaveBeenCalledWith("tenant-1", "property-1");
        expect(result).toEqual({ tenantId: "tenant-1" });
    });

    it("omits file storage paths from a tenant's own profile", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue({
            ...tenantRecord,
            rentalAgreement: { originalName: "agreement.pdf", storedName: "abc.pdf", mimeType: "application/pdf", size: 100, path: "/private/path/abc.pdf", uploadedAt: new Date() },
        } as any);
        const result = await tenantService.getTenantProfileForUser("tenant-1", "property-1");
        expect(result.rentalAgreement).not.toHaveProperty("path");
        expect(result.rentalAgreement).not.toHaveProperty("storedName");
        expect(result.rentalAgreement).toHaveProperty("originalName", "agreement.pdf");
    });
});
