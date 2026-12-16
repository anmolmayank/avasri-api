
import { Types } from "mongoose";

import * as tenantRepository from "../repositories/tenant.repository.js";
import * as membershipRepository from "../repositories/property-membership.repository.js";

import type { UpdateTenantData } from "../types/tenant.types.js";
import type {
    RentalAgreement,
    RentalAgreementStorageProvider,
} from "../models/tenant.model.js";


import storageService, {
    getStorageService,
} from "./storage/storage.factory.js";

import type { StoredFile } from "./storage/storage.interface.js";

import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

/**
 * ============================================================================
 * Storage Helpers
 * ============================================================================
 */

/**
 * Resolves the storage provider for an agreement.
 *
 * Existing records without storageProvider are treated as disk records.
 */
const getAgreementProvider = (
    agreement: RentalAgreement,
): RentalAgreementStorageProvider => {
    return agreement.storageProvider ?? "disk";
};

/**
 * Resolves the storage key for an agreement.
 *
 * Existing disk records use path.
 * New records use storageKey.
 */
const getAgreementStorageKey = (
    agreement: RentalAgreement,
): string => {
    const storageKey = agreement.storageKey ?? agreement.path;

    if (!storageKey) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Rental agreement storage location not found.",
        );
    }

    return storageKey;
};

/**
 * Creates an agreement metadata object from the storage adapter result.
 *
 * The legacy path field is populated only for disk storage.
 */
const createRentalAgreement = (
    storedFile: StoredFile,
): RentalAgreement => ({
    originalName: storedFile.originalName,
    storedName: storedFile.storedName,
    mimeType: storedFile.mimeType,
    size: storedFile.size,
    storageProvider: storedFile.storageProvider,
    storageKey: storedFile.storageKey,
    ...(storedFile.storageProvider === "disk"
        ? { path: storedFile.storageKey }
        : {}),
    uploadedAt: new Date(),
});

/**
 * Deletes an agreement using the provider recorded in its metadata.
 */
const deleteStoredAgreement = async (
    agreement: RentalAgreement,
): Promise<void> => {
    const provider = getAgreementProvider(agreement);
    const storageKey = getAgreementStorageKey(agreement);

    const providerService = getStorageService(provider);

    await providerService.delete(storageKey);
};

/**
 * Attempts cleanup without allowing a cleanup failure to undo
 * a database operation that has already succeeded.
 */
const cleanupStoredAgreement = async (
    agreement: RentalAgreement,
    context: string,
): Promise<void> => {
    try {
        await deleteStoredAgreement(agreement);
    } catch (error) {
        console.error(
            `${context}. Rental agreement cleanup failed.`,
            {
                provider: getAgreementProvider(agreement),
                storageKey: agreement.storageKey ?? agreement.path,
                error: error instanceof Error
                    ? error.message
                    : "Unknown error",
            },
        );
    }
};

/**
 * ============================================================================
 * Tenant Operations
 * ============================================================================
 */

/**
 * Creates a tenant within a property.
 */
export const createTenant = async (
    propertyId: string,
    tenantData: {
        tenantName: string;
        apartmentNumber: string;
        monthlyRent: number;
    },
) =>
    tenantRepository.createTenant({
        ...tenantData,
        propertyId: new Types.ObjectId(propertyId),
    });

/**
 * Retrieves all tenants belonging to a property.
 */
export const getAllTenants = (propertyId: string) =>
    tenantRepository.findAllTenants(propertyId);

/**
 * Updates tenant information.
 */
export const updateTenant = async (
    tenantId: string,
    propertyId: string,
    updateData: UpdateTenantData,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    return tenantRepository.updateTenantById(
        tenantId,
        propertyId,
        updateData,
    );
};

/**
 * ============================================================================
 * Upload Rental Agreement
 * ============================================================================
 *
 * Uploads a new agreement using the configured storage provider.
 *
 * Replacement sequence:
 *
 * 1. Validate tenant.
 * 2. Upload the new file.
 * 3. Update MongoDB metadata.
 * 4. Delete the previous file.
 *
 * The old file is not deleted before the new upload and database update
 * succeed. This prevents accidental loss of the existing agreement.
 */
export const uploadAgreement = async (
    tenantId: string,
    propertyId: string,
    file: Express.Multer.File,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    const previousAgreement = tenant.rentalAgreement;

    // Upload through the configured provider.
    const storedFile = await storageService.upload(file);

    const rentalAgreement = createRentalAgreement(storedFile);

    try {
        // Save the new agreement metadata.
        const updatedTenant = await tenantRepository.updateRentalAgreement(
            tenantId,
            propertyId,
            rentalAgreement,
        );

        if (!updatedTenant) {
            throw new ApiError(
                httpStatus.NOT_FOUND,
                "Tenant not found in the selected property.",
            );
        }

        // The new agreement is now saved. Clean up the old file.
        if (previousAgreement) {
            await cleanupStoredAgreement(
                previousAgreement,
                "Previous agreement replaced",
            );
        }

        return updatedTenant;
    } catch (error) {
        // Database update failed: remove the newly uploaded file.
        await cleanupStoredAgreement(
            rentalAgreement,
            "New agreement upload rollback",
        );

        throw error;
    }
};

/**
 * ============================================================================
 * Download Rental Agreement
 * ============================================================================
 *
 * Returns both agreement metadata and file contents.
 *
 * The controller is responsible for sending the file buffer over HTTP.
 */
export const downloadAgreement = async (
    tenantId: string,
    propertyId: string,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    const agreement = tenant.rentalAgreement;

    if (!agreement) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Rental agreement not found.",
        );
    }

    const provider = getAgreementProvider(agreement);
    const storageKey = getAgreementStorageKey(agreement);

    const providerService = getStorageService(provider);

    try {
        const buffer = await providerService.download(storageKey);

        return {
            agreement,
            buffer,
        };
    } catch (error) {
        const errorDetails = error as {
            code?: string;
            name?: string;
            $metadata?: {
                httpStatusCode?: number;
            };
        };

        const isMissingFile =
            errorDetails.code === "ENOENT" ||
            errorDetails.name === "NoSuchKey" ||
            errorDetails.$metadata?.httpStatusCode === 404;

        if (isMissingFile) {
            throw new ApiError(
                httpStatus.NOT_FOUND,
                "Rental agreement file not found.",
            );
        }

        console.error("Rental agreement download failed.", {
            tenantId,
            propertyId,
            provider,
            error: error instanceof Error
                ? error.message
                : "Unknown error",
        });

        throw new ApiError(
            httpStatus.INTERNAL_SERVER_ERROR,
            "Failed to download the rental agreement.",
        );
    }
};

/**
 * ============================================================================
 * Delete Rental Agreement
 * ============================================================================
 *
 * Removes metadata first, then attempts physical storage cleanup.
 *
 * If physical deletion fails, the agreement is no longer referenced
 * by the tenant record, but an orphaned storage object may remain.
 */
export const deleteAgreement = async (
    tenantId: string,
    propertyId: string,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    const agreement = tenant.rentalAgreement;

    if (!agreement) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Rental agreement not found.",
        );
    }

    // Remove the metadata first.
    const updatedTenant = await tenantRepository.removeRentalAgreement(
        tenantId,
        propertyId,
    );

    if (!updatedTenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    // Clean up the actual file using its recorded provider.
    await cleanupStoredAgreement(
        agreement,
        "Agreement deleted from tenant",
    );

    return updatedTenant;
};

/**
 * ============================================================================
 * Tenant Profile
 * ============================================================================
 *
 * Returns a tenant-facing DTO without internal storage information.
 */
export const getTenantProfileForUser = async (
    tenantId: string,
    propertyId: string,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant record not found.",
        );
    }

    const agreement = tenant.rentalAgreement;

    return {
        ...tenant,
        propertyId: tenant.propertyId.toString(),

        rentalAgreement: agreement
            ? {
                originalName: agreement.originalName,
                mimeType: agreement.mimeType,
                size: agreement.size,
                uploadedAt: agreement.uploadedAt,
            }
            : null,
    };
};

/**
 * ============================================================================
 * Delete Tenant
 * ============================================================================
 *
 * Deletes the tenant record and unlinks the tenant membership.
 * Cleans up the associated agreement using its recorded provider.
 */
export const deleteTenant = async (
    tenantId: string,
    propertyId: string,
) => {
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    const deletedTenant = await tenantRepository.deleteTenantById(
        tenantId,
        propertyId,
    );

    if (!deletedTenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant not found in the selected property.",
        );
    }

    // Detach the account from this property.
    // Other property memberships remain intact.
    try {
        await membershipRepository.unlinkTenant(
            tenantId,
            propertyId,
        );
    } catch (error) {
        console.error(
            "Tenant deleted but membership unlinking failed.",
            {
                tenantId,
                propertyId,
                error: error instanceof Error
                    ? error.message
                    : "Unknown error",
            },
        );
    }

    if (tenant.rentalAgreement) {
        await cleanupStoredAgreement(
            tenant.rentalAgreement,
            "Tenant deleted",
        );
    }

    return { tenantId };
};
