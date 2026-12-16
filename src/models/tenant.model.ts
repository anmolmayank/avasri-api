
/**
 * ============================================================================
 * File: tenant.model.ts
 * Layer: Model
 * ============================================================================
 *
 * Purpose
 * -------
 * Defines the MongoDB schema for Tenant documents.
 *
 * Responsibilities
 * ----------------
 * - Define the Tenant document structure.
 * - Define Rental Agreement metadata.
 * - Apply schema validation rules.
 * - Enable automatic timestamps.
 *
 * Notes
 * -----
 * Only metadata of uploaded rental agreements is stored in MongoDB.
 * Actual PDF files are stored using the configured storage provider.
 *
 * ============================================================================
 */

import {
    model,
    Schema,
    Types,
    type HydratedDocument,
} from "mongoose";

/**
 * ============================================================================
 * Rental Agreement
 * ============================================================================
 */

export type RentalAgreementStorageProvider = "disk" | "s3";

export interface RentalAgreement {
    /** Original uploaded filename. */
    originalName: string;

    /** Generated filename or object name. */
    storedName: string;

    /** MIME type. */
    mimeType: string;

    /** File size in bytes. */
    size: number;

    /**
     * Legacy filesystem path.
     *
     * Existing rental agreements use this field.
     * New uploads use storageKey instead.
     */
    path?: string;

    /**
     * Storage provider used for this agreement.
     *
     * Missing provider on an existing record means disk.
     */
    storageProvider?: RentalAgreementStorageProvider;

    /**
     * Provider-specific storage identifier.
     *
     * Disk: filesystem path.
     * S3: object key.
     */
    storageKey?: string;

    /** Upload timestamp. */
    uploadedAt: Date;
}

/**
 * ============================================================================
 * Tenant
 * ============================================================================
 */

export interface Tenant {
    /** Property boundary for this tenant record. */
    propertyId: Types.ObjectId;

    /** Tenant full name. */
    tenantName: string;

    /** Apartment number. */
    apartmentNumber: string;

    /** Monthly rent. */
    monthlyRent: number;

    /** Rental agreement metadata. Null until uploaded. */
    rentalAgreement: RentalAgreement | null;

    /** Creation timestamp. */
    createdAt: Date;

    /** Last update timestamp. */
    updatedAt: Date;
}

/** Represents a hydrated Tenant document. */
export type TenantDocument = HydratedDocument<Tenant>;

/**
 * ============================================================================
 * Rental Agreement Schema
 * ============================================================================
 */

const rentalAgreementSchema = new Schema<RentalAgreement>(
    {
        originalName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 255,
        },

        storedName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 255,
        },

        mimeType: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        size: {
            type: Number,
            required: true,
            min: 0,
        },

        /**
         * Retained for compatibility with existing disk records.
         */
        path: {
            type: String,
            trim: true,
        },

        storageProvider: {
            type: String,
            enum: ["disk", "s3"],
        },

        storageKey: {
            type: String,
            trim: true,
        },

        uploadedAt: {
            type: Date,
            default: Date.now,
        },
    },
    {
        _id: false,
    },
);

/**
 * ============================================================================
 * Tenant Schema
 * ============================================================================
 */

const tenantSchema = new Schema<Tenant>(
    {
        propertyId: {
            type: Schema.Types.ObjectId,
            ref: "Property",
            required: true,
            index: true,
        },

        tenantName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        apartmentNumber: {
            type: String,
            required: true,
            trim: true,
            maxlength: 20,
        },

        monthlyRent: {
            type: Number,
            required: true,
            min: 0,
        },

        rentalAgreement: {
            type: rentalAgreementSchema,
            default: null,
        },
    },
    {
        timestamps: true,
        versionKey: false,
    },
);

tenantSchema.index(
    { propertyId: 1, apartmentNumber: 1 },
    { unique: true },
);

/**
 * ============================================================================
 * Tenant Model
 * ============================================================================
 */

const TenantModel = model<Tenant>("Tenant", tenantSchema);

export default TenantModel;

/**
 * ============================================================================
 * Learning Notes
 * ============================================================================
 *
 * 1. Rental Agreement is an embedded schema because it belongs to one tenant.
 *
 * 2. _id: false prevents Mongoose from generating an unnecessary ObjectId
 *    for the embedded document.
 *
 * 3. path is retained for legacy disk-based agreements.
 *
 * 4. storageProvider and storageKey support provider-independent storage.
 *
 * 5. A missing storageProvider on an existing agreement is interpreted as
 *    "disk" by the service layer.
 *
 * ============================================================================
 */
