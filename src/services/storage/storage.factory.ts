
import { env } from "../../config/env.js";
import type { StorageProvider } from "../../config/env.js";

import type { StorageService } from "./storage.interface.js";

import diskStorageService from "./disk-storage.service.js";
import s3StorageService from "./s3-storage.service.js";

/**
 * Returns a storage implementation for a specific provider.
 *
 * This is useful when accessing existing documents because their
 * storage provider may differ from the current application setting.
 */
export const getStorageService = (
    provider: StorageProvider,
): StorageService => {
    switch (provider) {
        case "disk":
            return diskStorageService;

        case "s3":
            return s3StorageService;

        default: {
            const unsupportedProvider: never = provider;

            throw new Error(
                `Unsupported file storage provider: ${unsupportedProvider}`,
            );
        }
    }
};

/**
 * Default storage service.
 *
 * Used for new uploads based on FILE_STORAGE_PROVIDER.
 */
const storageService = getStorageService(env.fileStorageProvider);

export default storageService;
