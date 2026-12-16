
import {
    beforeEach,
    describe,
    expect,
    it,
    vi,
} from "vitest";

/**
 * ============================================================================
 * Mock dependencies
 * ============================================================================
 *
 * Repository methods are mocked directly instead of spying on Mongoose
 * Query-returning functions.
 *
 * This keeps these unit tests independent of Mongoose Query types.
 */

const {
    mockFindAllTenants,
    mockFindTenantById,
    mockUpdateTenantById,
    mockUpdateRentalAgreement,
    mockRemoveRentalAgreement,
    mockDeleteTenantById,
    mockUnlinkTenant,

    mockStorageUpload,
    mockDiskDownload,
    mockS3Download,
    mockDiskDelete,
    mockS3Delete,
} = vi.hoisted(() => ({
    mockFindAllTenants: vi.fn(),
    mockFindTenantById: vi.fn(),
    mockUpdateTenantById: vi.fn(),
    mockUpdateRentalAgreement: vi.fn(),
    mockRemoveRentalAgreement: vi.fn(),
    mockDeleteTenantById: vi.fn(),
    mockUnlinkTenant: vi.fn(),

    mockStorageUpload: vi.fn(),
    mockDiskDownload: vi.fn(),
    mockS3Download: vi.fn(),
    mockDiskDelete: vi.fn(),
    mockS3Delete: vi.fn(),
}));

/**
 * Mock tenant repository.
 */
vi.mock("../../repositories/tenant.repository.js", () => ({
    findAllTenants: mockFindAllTenants,
    findTenantById: mockFindTenantById,
    updateTenantById: mockUpdateTenantById,
    updateRentalAgreement: mockUpdateRentalAgreement,
    removeRentalAgreement: mockRemoveRentalAgreement,
    deleteTenantById: mockDeleteTenantById,
}));

/**
 * Mock membership repository.
 */
vi.mock("../../repositories/property-membership.repository.js", () => ({
    unlinkTenant: mockUnlinkTenant,
}));

/**
 * Mock storage factory.
 */
vi.mock("../../services/storage/storage.factory.js", () => ({
    default: {
        upload: mockStorageUpload,
    },

    getStorageService: (provider: string) =>
        provider === "s3"
            ? {
                download: mockS3Download,
                delete: mockS3Delete,
            }
            : {
                download: mockDiskDownload,
                delete: mockDiskDelete,
            },
}));

import * as tenantService from "../../services/tenant.service.js";

/**
 * ============================================================================
 * Test fixtures
 * ============================================================================
 */

const tenantRecord = {
    _id: "tenant-1",
    propertyId: "property-1",
    tenantName: "Asha Kumar",
    apartmentNumber: "A-101",
    monthlyRent: 25000,
    rentalAgreement: null,
};

const mockFile = {
    originalname: "rental-agreement.pdf",
    filename: "generated-agreement.pdf",
    mimetype: "application/pdf",
    size: 1024,
    path: "/uploads/rental-agreements/generated-agreement.pdf",
    buffer: Buffer.from("sample agreement"),
} as Express.Multer.File;

/**
 * Legacy disk agreement.
 */
const mockDiskAgreement = {
    originalName: "rental-agreement.pdf",
    storedName: "generated-agreement.pdf",
    mimeType: "application/pdf",
    size: 1024,
    path: "/uploads/rental-agreements/generated-agreement.pdf",
    uploadedAt: new Date(),
};

/**
 * New S3 agreement.
 */
const mockS3Agreement = {
    originalName: "rental-agreement.pdf",
    storedName: "generated-agreement.pdf",
    mimeType: "application/pdf",
    size: 1024,
    storageProvider: "s3" as const,
    storageKey: "rental-agreements/generated-agreement.pdf",
    uploadedAt: new Date(),
};

/**
 * S3 adapter upload result.
 */
const mockStoredS3File = {
    originalName: "rental-agreement.pdf",
    storedName: "generated-agreement.pdf",
    mimeType: "application/pdf",
    size: 1024,
    storageProvider: "s3" as const,
    storageKey: "rental-agreements/generated-agreement.pdf",
};

/**
 * ============================================================================
 * Tenant Service Tests
 * ============================================================================
 */

describe("Tenant service", () => {
    beforeEach(() => {
        vi.clearAllMocks();

        // Default successful storage responses.
        mockStorageUpload.mockResolvedValue(mockStoredS3File);

        mockDiskDownload.mockResolvedValue(
            Buffer.from("disk agreement"),
        );

        mockS3Download.mockResolvedValue(
            Buffer.from("s3 agreement"),
        );

        mockDiskDelete.mockResolvedValue(undefined);
        mockS3Delete.mockResolvedValue(undefined);

        mockUnlinkTenant.mockResolvedValue({
            acknowledged: true,
            matchedCount: 1,
            modifiedCount: 1,
        });
    });

    /**
     * ========================================================================
     * Property isolation
     * ========================================================================
     */

    describe("Property isolation", () => {
        it("passes propertyId when listing tenants", async () => {
            mockFindAllTenants.mockResolvedValue([tenantRecord]);

            const result = await tenantService.getAllTenants(
                "property-1",
            );

            expect(mockFindAllTenants).toHaveBeenCalledWith(
                "property-1",
            );

            expect(result).toHaveLength(1);
        });

        it("updates only a tenant belonging to the selected property", async () => {
            mockFindTenantById.mockResolvedValue(tenantRecord);

            mockUpdateTenantById.mockResolvedValue({
                ...tenantRecord,
                monthlyRent: 28000,
            });

            const result = await tenantService.updateTenant(
                "tenant-1",
                "property-1",
                { monthlyRent: 28000 },
            );

            expect(mockFindTenantById).toHaveBeenCalledWith(
                "tenant-1",
                "property-1",
            );

            expect(mockUpdateTenantById).toHaveBeenCalledWith(
                "tenant-1",
                "property-1",
                { monthlyRent: 28000 },
            );

            expect(result?.monthlyRent).toBe(28000);
        });

        it("rejects a cross-property tenant ID before updating", async () => {
            mockFindTenantById.mockResolvedValue(null);

            await expect(
                tenantService.updateTenant(
                    "tenant-1",
                    "property-2",
                    { monthlyRent: 28000 },
                ),
            ).rejects.toThrow(
                "Tenant not found in the selected property.",
            );

            expect(mockUpdateTenantById).not.toHaveBeenCalled();
        });
    });

    /**
     * ========================================================================
     * Upload agreement
     * ========================================================================
     */

    describe("Upload agreement", () => {
        it("uploads a new agreement and saves S3 metadata", async () => {
            mockFindTenantById.mockResolvedValue(tenantRecord);

            mockUpdateRentalAgreement.mockImplementation(
                async (_tenantId, _propertyId, agreement) => ({
                    ...tenantRecord,
                    rentalAgreement: agreement,
                }),
            );

            const result = await tenantService.uploadAgreement(
                "tenant-1",
                "property-1",
                mockFile,
            );

            expect(mockStorageUpload).toHaveBeenCalledWith(mockFile);

            expect(mockUpdateRentalAgreement).toHaveBeenCalledWith(
                "tenant-1",
                "property-1",
                expect.objectContaining({
                    originalName: "rental-agreement.pdf",
                    storageProvider: "s3",
                    storageKey: mockStoredS3File.storageKey,
                }),
            );

            expect(result.rentalAgreement?.storageProvider).toBe("s3");
        });

        it("does not upload when the tenant does not exist", async () => {
            mockFindTenantById.mockResolvedValue(null);

            await expect(
                tenantService.uploadAgreement(
                    "tenant-1",
                    "property-1",
                    mockFile,
                ),
            ).rejects.toThrow(
                "Tenant not found in the selected property.",
            );

            expect(mockStorageUpload).not.toHaveBeenCalled();
        });

        it("does not delete the previous agreement when new upload fails", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockDiskAgreement,
            });

            mockStorageUpload.mockRejectedValue(
                new Error("Upload failed"),
            );

            await expect(
                tenantService.uploadAgreement(
                    "tenant-1",
                    "property-1",
                    mockFile,
                ),
            ).rejects.toThrow("Upload failed");

            expect(mockDiskDelete).not.toHaveBeenCalled();
        });

        it("cleans up the newly uploaded file when database update fails", async () => {
            mockFindTenantById.mockResolvedValue(tenantRecord);

            mockUpdateRentalAgreement.mockRejectedValue(
                new Error("Database update failed"),
            );

            await expect(
                tenantService.uploadAgreement(
                    "tenant-1",
                    "property-1",
                    mockFile,
                ),
            ).rejects.toThrow("Database update failed");

            expect(mockS3Delete).toHaveBeenCalledWith(
                mockStoredS3File.storageKey,
            );
        });

        it("deletes the previous disk agreement after successful replacement", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockDiskAgreement,
            });

            mockUpdateRentalAgreement.mockImplementation(
                async (_tenantId, _propertyId, agreement) => ({
                    ...tenantRecord,
                    rentalAgreement: agreement,
                }),
            );

            await tenantService.uploadAgreement(
                "tenant-1",
                "property-1",
                mockFile,
            );

            expect(mockDiskDelete).toHaveBeenCalledWith(
                mockDiskAgreement.path,
            );
        });
    });

    /**
     * ========================================================================
     * Download agreement
     * ========================================================================
     */

    describe("Download agreement", () => {
        it("downloads a legacy disk agreement using its path", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockDiskAgreement,
            });

            const result = await tenantService.downloadAgreement(
                "tenant-1",
                "property-1",
            );

            expect(mockDiskDownload).toHaveBeenCalledWith(
                mockDiskAgreement.path,
            );

            expect(result.buffer.toString()).toBe("disk agreement");
            expect(result.agreement).toEqual(mockDiskAgreement);
        });

        it("downloads an S3 agreement using its storage key", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockS3Agreement,
            });

            const result = await tenantService.downloadAgreement(
                "tenant-1",
                "property-1",
            );

            expect(mockS3Download).toHaveBeenCalledWith(
                mockS3Agreement.storageKey,
            );

            expect(result.buffer.toString()).toBe("s3 agreement");
        });

        it("rejects download when the agreement does not exist", async () => {
            mockFindTenantById.mockResolvedValue(tenantRecord);

            await expect(
                tenantService.downloadAgreement(
                    "tenant-1",
                    "property-1",
                ),
            ).rejects.toThrow("Rental agreement not found.");
        });
    });

    /**
     * ========================================================================
     * Delete agreement
     * ========================================================================
     */

    describe("Delete agreement", () => {
        it("removes metadata and deletes the S3 object", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockS3Agreement,
            });

            mockRemoveRentalAgreement.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: null,
            });

            await tenantService.deleteAgreement(
                "tenant-1",
                "property-1",
            );

            expect(mockRemoveRentalAgreement).toHaveBeenCalledWith(
                "tenant-1",
                "property-1",
            );

            expect(mockS3Delete).toHaveBeenCalledWith(
                mockS3Agreement.storageKey,
            );
        });

        it("does not delete the file if metadata removal fails", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockS3Agreement,
            });

            mockRemoveRentalAgreement.mockRejectedValue(
                new Error("Database update failed"),
            );

            await expect(
                tenantService.deleteAgreement(
                    "tenant-1",
                    "property-1",
                ),
            ).rejects.toThrow("Database update failed");

            expect(mockS3Delete).not.toHaveBeenCalled();
        });
    });

    /**
     * ========================================================================
     * Tenant deletion
     * ========================================================================
     */

    describe("Tenant deletion", () => {
        it("unlinks only this property's membership", async () => {
            mockFindTenantById.mockResolvedValue(tenantRecord);

            mockDeleteTenantById.mockResolvedValue(tenantRecord);

            const result = await tenantService.deleteTenant(
                "tenant-1",
                "property-1",
            );

            expect(mockUnlinkTenant).toHaveBeenCalledWith(
                "tenant-1",
                "property-1",
            );

            expect(result).toEqual({
                tenantId: "tenant-1",
            });
        });

        it("deletes the agreement using its recorded provider", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockS3Agreement,
            });

            mockDeleteTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockS3Agreement,
            });

            await tenantService.deleteTenant(
                "tenant-1",
                "property-1",
            );

            expect(mockS3Delete).toHaveBeenCalledWith(
                mockS3Agreement.storageKey,
            );
        });
    });

    /**
     * ========================================================================
     * Tenant profile
     * ========================================================================
     */

    describe("Tenant profile", () => {
        it("omits file storage paths from a tenant's own profile", async () => {
            mockFindTenantById.mockResolvedValue({
                ...tenantRecord,
                rentalAgreement: mockDiskAgreement,
            });

            const result = await tenantService.getTenantProfileForUser(
                "tenant-1",
                "property-1",
            );

            expect(result.rentalAgreement).not.toHaveProperty("path");
            expect(result.rentalAgreement).not.toHaveProperty("storageKey");
            expect(result.rentalAgreement).not.toHaveProperty("storedName");

            expect(result.rentalAgreement).toHaveProperty(
                "originalName",
                "rental-agreement.pdf",
            );
        });
    });
});
