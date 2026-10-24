import fs from "node:fs/promises";
import { Types } from "mongoose";
import * as tenantRepository from "../repositories/tenant.repository.js";
import * as membershipRepository from "../repositories/property-membership.repository.js";
import type { UpdateTenantData } from "../types/tenant.types.js";
import type { RentalAgreement } from "../models/tenant.model.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

export const createTenant = async (propertyId: string, tenantData: {
    tenantName: string; apartmentNumber: string; monthlyRent: number;
}) => tenantRepository.createTenant({ ...tenantData, propertyId: new Types.ObjectId(propertyId) });

export const getAllTenants = (propertyId: string) => tenantRepository.findAllTenants(propertyId);

export const updateTenant = async (tenantId: string, propertyId: string, updateData: UpdateTenantData) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");
    return tenantRepository.updateTenantById(tenantId, propertyId, updateData);
};

export const uploadAgreement = async (tenantId: string, propertyId: string, file: Express.Multer.File) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");

    if (tenant.rentalAgreement?.path) {
        try { await fs.unlink(tenant.rentalAgreement.path); }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Failed to replace the previous rental agreement file.");
            }
        }
    }

    const rentalAgreement: RentalAgreement = {
        originalName: file.originalname,
        storedName: file.filename,
        mimeType: file.mimetype,
        size: file.size,
        path: file.path,
        uploadedAt: new Date(),
    };
    return tenantRepository.updateRentalAgreement(tenantId, propertyId, rentalAgreement);
};

export const downloadAgreement = async (tenantId: string, propertyId: string) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");
    if (!tenant.rentalAgreement?.path) throw new ApiError(httpStatus.NOT_FOUND, "Rental agreement not found.");
    try { await fs.access(tenant.rentalAgreement.path); }
    catch { throw new ApiError(httpStatus.NOT_FOUND, "Rental agreement file not found."); }
    return tenant.rentalAgreement;
};

export const deleteAgreement = async (tenantId: string, propertyId: string) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");
    if (!tenant.rentalAgreement?.path) throw new ApiError(httpStatus.NOT_FOUND, "Rental agreement not found.");
    try { await fs.unlink(tenant.rentalAgreement.path); }
    catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
            throw new ApiError(httpStatus.INTERNAL_SERVER_ERROR, "Failed to delete the rental agreement file.");
        }
    }
    return tenantRepository.removeRentalAgreement(tenantId, propertyId);
};

/** Returns a tenant-facing DTO without filesystem paths or storage filenames. */
export const getTenantProfileForUser = async (tenantId: string, propertyId: string) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant record not found.");
    const agreement = tenant.rentalAgreement;
    return {
        ...tenant,
        propertyId: tenant.propertyId.toString(),
        rentalAgreement: agreement ? {
            originalName: agreement.originalName,
            mimeType: agreement.mimeType,
            size: agreement.size,
            uploadedAt: agreement.uploadedAt,
        } : null,
    };
};

export const deleteTenant = async (tenantId: string, propertyId: string) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");

    const deletedTenant = await tenantRepository.deleteTenantById(tenantId, propertyId);
    if (!deletedTenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant not found in the selected property.");

    // Detach the account from this property; the account and other property memberships remain intact.
    try { await membershipRepository.unlinkTenant(tenantId, propertyId); }
    catch (error) {
        console.error("Tenant deleted but membership unlinking failed.", {
            tenantId, propertyId, error: error instanceof Error ? error.message : "Unknown error",
        });
    }

    if (tenant.rentalAgreement?.path) {
        try { await fs.unlink(tenant.rentalAgreement.path); }
        catch (error) {
            if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
                console.error("Tenant deleted but agreement cleanup failed.", { tenantId, propertyId, error });
            }
        }
    }
    return { tenantId };
};
