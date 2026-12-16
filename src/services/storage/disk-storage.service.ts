
/**
 * ============================================================================
 * File: disk-storage.service.ts
 * Layer: Storage
 * ============================================================================
 *
 * Purpose
 * -------
 * Implements local filesystem storage for uploaded files.
 *
 * Responsibilities
 * ----------------
 * - Register files already saved by Multer.
 * - Read files from the local filesystem.
 * - Delete files from the local filesystem.
 *
 * Note
 * ----
 * Multer diskStorage() saves the file before this service is called.
 * Therefore, upload() does not write the file again.
 *
 * ============================================================================
 */

import fs from "node:fs/promises";
import path from "node:path";

import { UPLOAD_DIRECTORY } from "../../constants/upload.constants.js";

import type {
    StoredFile,
    StorageService,
} from "./storage.interface.js";

/**
 * ============================================================================
 * Resolve and Validate Storage Path
 * ============================================================================
 *
 * Ensures that a requested file belongs to the configured upload directory.
 *
 * This prevents paths outside the upload directory from being accessed.
 */
const resolveStoragePath = (storageKey: string): string => {
    const uploadRoot = path.resolve(UPLOAD_DIRECTORY);
    const resolvedPath = path.resolve(storageKey);

    const relativePath = path.relative(
        uploadRoot,
        resolvedPath,
    );

    if (
        !relativePath ||
        relativePath.startsWith("..") ||
        path.isAbsolute(relativePath)
    ) {
        throw new Error("Invalid rental agreement storage path.");
    }

    return resolvedPath;
};

/**
 * ============================================================================
 * Disk Storage Service
 * ============================================================================
 */
class DiskStorageService implements StorageService {

    /**
     * Register a file already saved by Multer.
     */
    async upload(
        file: Express.Multer.File,
    ): Promise<StoredFile> {

        if (!file.path || !file.filename) {
            throw new Error(
                "Disk storage requires a file saved by Multer diskStorage.",
            );
        }

        return {
            originalName: file.originalname,
            storedName: file.filename,
            mimeType: file.mimetype,
            size: file.size,
            storageProvider: "disk",
            storageKey: file.path,
        };
    }

    /**
     * Read a file from the local filesystem.
     */
    async download(
        storageKey: string,
    ): Promise<Buffer> {

        const filePath = resolveStoragePath(storageKey);

        return fs.readFile(filePath);
    }

    /**
     * Delete a file from the local filesystem.
     */
    async delete(
        storageKey: string,
    ): Promise<void> {

        const filePath = resolveStoragePath(storageKey);

        await fs.unlink(filePath);
    }
}

/**
 * ============================================================================
 * Export Singleton Instance
 * ============================================================================
 */
const diskStorageService = new DiskStorageService();

export default diskStorageService;
