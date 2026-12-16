
/**
 * ============================================================================
 * Tenant Controller
 * ============================================================================
 *
 * Purpose
 * -------
 * Handles HTTP requests and responses for Tenant operations.
 *
 * Responsibilities
 * ----------------
 * - Receive validated HTTP requests.
 * - Call the appropriate Tenant service.
 * - Return standardized API responses.
 *
 * Business logic belongs to the Service layer.
 * Database operations belong to the Repository layer.
 *
 * ============================================================================
 */

import type {
    Request,
    Response,
} from "express";

import * as tenantService from "../services/tenant.service.js";

import * as ApiResponse from "../utils/ApiResponse.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";
import catchAsync from "../utils/catchAsync.js";

import type {
    UpdateTenantData,
} from "../types/tenant.types.js";

import { recordActivity } from "../services/activity-log.service.js";

/**
 * ============================================================================
 * Shared Download Response
 * ============================================================================
 *
 * Sends a file buffer as a downloadable attachment.
 *
 * This works for both local disk and S3 storage.
 */
const sendAgreementDownload = (
    res: Response,
    agreement: {
        originalName: string;
        mimeType: string;
    },
    buffer: Buffer,
) => {
    res.setHeader("Cache-Control", "private, no-store");

    res.type(agreement.mimeType);
    res.attachment(agreement.originalName);

    return res.send(buffer);
};

/**
 * ============================================================================
 * Create Tenant
 * ============================================================================
 *
 * POST /api/v1/tenants
 */
export const createTenant = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { body } = req.validated;

        const tenant = await tenantService.createTenant(
            req.propertyContext!.propertyId,
            body as {
                tenantName: string;
                apartmentNumber: string;
                monthlyRent: number;
            },
        );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "TENANT_CREATED",
            description: `Created tenant "${tenant.tenantName}" in apartment ${tenant.apartmentNumber}.`,
            target_type: "tenant",
            target_id: String(tenant._id),
        });

        return ApiResponse.created(
            res,
            tenant,
            "Tenant created successfully.",
        );
    },
);

/**
 * ============================================================================
 * Get All Tenants
 * ============================================================================
 *
 * GET /api/v1/tenants
 */
export const getAllTenants = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const tenants = await tenantService.getAllTenants(
            req.propertyContext!.propertyId,
        );

        return ApiResponse.ok(
            res,
            tenants,
            "Tenants fetched successfully.",
        );
    },
);

/**
 * ============================================================================
 * Update Tenant
 * ============================================================================
 *
 * PATCH /api/v1/tenants/:tenantId
 */
export const updateTenant = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { tenantId } = req.validated.params as {
            tenantId: string;
        };

        const { body } = req.validated;

        const updatedTenant = await tenantService.updateTenant(
            tenantId,
            req.propertyContext!.propertyId,
            body as UpdateTenantData,
        );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "TENANT_UPDATED",
            description: `Updated tenant ${tenantId}.`,
            target_type: "tenant",
            target_id: tenantId,
        });

        return ApiResponse.ok(
            res,
            updatedTenant,
            "Tenant updated successfully.",
        );
    },
);

/**
 * ============================================================================
 * Upload Rental Agreement
 * ============================================================================
 *
 * POST /api/v1/tenants/:tenantId/agreement
 */
export const uploadAgreement = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { tenantId } = req.validated.params as {
            tenantId: string;
        };

        const updatedTenant = await tenantService.uploadAgreement(
            tenantId,
            req.propertyContext!.propertyId,
            req.file as Express.Multer.File,
        );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "RENTAL_AGREEMENT_UPLOADED",
            description: `Uploaded a rental agreement for tenant ${tenantId}.`,
            target_type: "tenant",
            target_id: tenantId,
        });

        return ApiResponse.ok(
            res,
            updatedTenant,
            "Rental agreement uploaded successfully.",
        );
    },
);

/**
 * ============================================================================
 * Download Rental Agreement
 * ============================================================================
 *
 * GET /api/v1/tenants/:tenantId/agreement
 */
export const downloadAgreement = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { tenantId } = req.validated.params as {
            tenantId: string;
        };

        const { agreement, buffer } =
            await tenantService.downloadAgreement(
                tenantId,
                req.propertyContext!.propertyId,
            );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "RENTAL_AGREEMENT_DOWNLOADED",
            description: `Downloaded the rental agreement for tenant ${tenantId}.`,
            target_type: "tenant",
            target_id: tenantId,
        });

        return sendAgreementDownload(
            res,
            agreement,
            buffer,
        );
    },
);

/**
 * ============================================================================
 * Delete Rental Agreement
 * ============================================================================
 *
 * DELETE /api/v1/tenants/:tenantId/agreement
 */
export const deleteAgreement = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { tenantId } = req.validated.params as {
            tenantId: string;
        };

        await tenantService.deleteAgreement(
            tenantId,
            req.propertyContext!.propertyId,
        );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "RENTAL_AGREEMENT_DELETED",
            description: `Deleted the rental agreement for tenant ${tenantId}.`,
            target_type: "tenant",
            target_id: tenantId,
        });

        return ApiResponse.ok(
            res,
            null,
            "Rental agreement deleted successfully.",
        );
    },
);

/**
 * ============================================================================
 * Get Current Tenant
 * ============================================================================
 *
 * GET /api/v1/tenants/me
 *
 * Tenant can only retrieve their linked tenant record.
 */
export const getMyTenant = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const tenantId = req.propertyContext?.tenantId;

        if (!tenantId) {
            throw new ApiError(
                httpStatus.FORBIDDEN,
                "This property membership is not linked to a tenant record.",
            );
        }

        const tenant = await tenantService.getTenantProfileForUser(
            tenantId,
            req.propertyContext!.propertyId,
        );

        return ApiResponse.ok(
            res,
            tenant,
            "Tenant profile fetched successfully.",
        );
    },
);

/**
 * ============================================================================
 * Download Current Tenant Agreement
 * ============================================================================
 *
 * GET /api/v1/tenants/me/agreement
 *
 * Tenant can only download their own agreement.
 */
export const downloadMyAgreement = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const tenantId = req.propertyContext?.tenantId;

        if (!tenantId) {
            throw new ApiError(
                httpStatus.FORBIDDEN,
                "This property membership is not linked to a tenant record.",
            );
        }

        const { agreement, buffer } =
            await tenantService.downloadAgreement(
                tenantId,
                req.propertyContext!.propertyId,
            );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "tenant",
            action: "RENTAL_AGREEMENT_DOWNLOADED",
            description: "Downloaded their rental agreement.",
            target_type: "tenant",
            target_id: tenantId,
        });

        return sendAgreementDownload(
            res,
            agreement,
            buffer,
        );
    },
);

/**
 * ============================================================================
 * Delete Tenant
 * ============================================================================
 *
 * DELETE /api/v1/tenants/:tenantId
 *
 * Owner-only tenant deletion.
 */
export const deleteTenant = catchAsync(
    async (
        req: Request,
        res: Response,
    ) => {
        const { tenantId } = req.validated.params as {
            tenantId: string;
        };

        await tenantService.deleteTenant(
            tenantId,
            req.propertyContext!.propertyId,
        );

        await recordActivity({
            property_id: req.propertyContext!.propertyId,
            actor_id: String(req.user!._id),
            actor_role: "owner",
            action: "TENANT_DELETED",
            description: `Deleted tenant ${tenantId}.`,
            target_type: "tenant",
            target_id: tenantId,
        });

        return ApiResponse.ok(
            res,
            null,
            "Tenant deleted successfully.",
        );
    },
);
