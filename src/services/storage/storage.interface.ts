
import type { StorageProvider } from "../../config/env.js";

/**
 * Metadata returned after a successful file upload.
 */
export interface StoredFile {
    originalName: string;
    storedName: string;
    mimeType: string;
    size: number;
    storageProvider: StorageProvider;
    storageKey: string;
}

/**
 * Common contract for all storage providers.
 */
export interface StorageService {
    upload(file: Express.Multer.File): Promise<StoredFile>;

    download(storageKey: string): Promise<Buffer>;

    delete(storageKey: string): Promise<void>;
}
