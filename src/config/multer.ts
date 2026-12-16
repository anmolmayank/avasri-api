
/**
 * ============================================================================
 * File: multer.ts
 * Layer: Configuration
 * ============================================================================
 *
 * Purpose
 * -------
 * Configures Multer dynamically based on the selected storage provider.
 *
 * Supported providers:
 * - disk: Stores uploaded files on the local filesystem.
 * - s3: Keeps uploaded files temporarily in memory for S3 upload.
 *
 * ============================================================================
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import multer from "multer";

import {
    ALLOWED_MIME_TYPES,
    MULTER_LIMITS,
    UPLOAD_DIRECTORY,
} from "../constants/upload.constants.js";

import { env } from "./env.js";

import type {
    FileFilterCallback,
    StorageEngine,
} from "multer";

import type {
    Request,
} from "express";

/**
 * ============================================================================
 * Disk Storage Configuration
 * ============================================================================
 *
 * Create the local upload directory only when disk storage is selected.
 *
 * This prevents unnecessary filesystem operations when using S3.
 */
const createDiskStorage = (): StorageEngine => {
    if (!fs.existsSync(UPLOAD_DIRECTORY)) {
        fs.mkdirSync(
            UPLOAD_DIRECTORY,
            {
                recursive: true,
            },
        );
    }

    return multer.diskStorage({
        destination(
            req: Request,
            file: Express.Multer.File,
            callback,
        ): void {
            callback(
                null,
                UPLOAD_DIRECTORY,
            );
        },

        filename(
            req: Request,
            file: Express.Multer.File,
            callback,
        ): void {
            const extension = path.extname(
                file.originalname,
            );

            const uniqueFilename =
                `${crypto.randomUUID()}${extension}`;

            callback(
                null,
                uniqueFilename,
            );
        },
    });
};

/**
 * ============================================================================
 * Memory Storage Configuration
 * ============================================================================
 *
 * Files are temporarily stored as Buffer objects in memory.
 *
 * The buffer will later be passed to the S3 storage service.
 */
const createMemoryStorage = (): StorageEngine => {
    return multer.memoryStorage();
};

/**
 * ============================================================================
 * Storage Provider Selection
 * ============================================================================
 *
 * Select the Multer storage engine during application initialization.
 */
const storage: StorageEngine =
    env.fileStorageProvider === "s3"
        ? createMemoryStorage()
        : createDiskStorage();

/**
 * ============================================================================
 * File Filter
 * ============================================================================
 *
 * This validation is shared by both storage providers.
 */
const fileFilter = (
    req: Request,
    file: Express.Multer.File,
    callback: FileFilterCallback,
): void => {
    const extension = path
        .extname(file.originalname)
        .toLowerCase();

    const isPdfExtension =
        extension === ".pdf";

    const isPdfMime =
        ALLOWED_MIME_TYPES.has(
            file.mimetype,
        );

    if (
        isPdfExtension &&
        isPdfMime
    ) {
        callback(
            null,
            true,
        );

        return;
    }

    callback(
        new Error(
            "Rental agreement must be uploaded as a PDF document.",
        ),
    );
};

/**
 * ============================================================================
 * Multer Instance
 * ============================================================================
 */
const upload = multer({
    storage,

    fileFilter,

    limits: MULTER_LIMITS,
});

export default upload;
