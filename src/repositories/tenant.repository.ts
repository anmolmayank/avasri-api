import TenantModel from "../models/tenant.model.js";
import type { RentalAgreement, Tenant } from "../models/tenant.model.js";
import type { UpdateTenantData } from "../types/tenant.types.js";

export const createTenant = (tenant: Omit<Tenant, "rentalAgreement" | "createdAt" | "updatedAt">) =>
    TenantModel.create(tenant);

export const findAllTenants = (propertyId: string) =>
    TenantModel.find({ propertyId }).sort({ apartmentNumber: 1 }).lean();

/** Every tenant lookup from an HTTP route is scoped to the selected property. */
export const findTenantById = (tenantId: string, propertyId: string) =>
    TenantModel.findOne({ _id: tenantId, propertyId }).lean();

export const updateTenantById = (tenantId: string, propertyId: string, update: UpdateTenantData) =>
    TenantModel.findOneAndUpdate(
        { _id: tenantId, propertyId },
        update,
        { new: true, runValidators: true, lean: true },
    );

export const updateRentalAgreement = (tenantId: string, propertyId: string, rentalAgreement: RentalAgreement) =>
    TenantModel.findOneAndUpdate(
        { _id: tenantId, propertyId },
        { rentalAgreement },
        { new: true, runValidators: true, lean: true },
    );

export const removeRentalAgreement = (tenantId: string, propertyId: string) =>
    TenantModel.findOneAndUpdate(
        { _id: tenantId, propertyId },
        { rentalAgreement: null },
        { new: true, runValidators: true, lean: true },
    );

export const deleteTenantById = (tenantId: string, propertyId: string) =>
    TenantModel.findOneAndDelete({ _id: tenantId, propertyId }).lean();
