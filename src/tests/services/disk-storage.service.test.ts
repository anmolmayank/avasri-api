
import fs from "node:fs/promises";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import diskStorageService from "../../services/storage/disk-storage.service.js";
import { UPLOAD_DIRECTORY } from "../../constants/upload.constants.js";

describe("DiskStorageService", () => {
    const uploadRoot = path.resolve(UPLOAD_DIRECTORY);
    const storageKey = path.join(
        UPLOAD_DIRECTORY,
        "test-agreement.pdf",
    );

    afterEach(() => {
        vi.restoreAllMocks();
    });

    describe("upload", () => {
        it("should return metadata for a file saved by Multer", async () => {
            const file = {
                originalname: "agreement.pdf",
                filename: "generated-id.pdf",
                path: storageKey,
                mimetype: "application/pdf",
                size: 1024,
            } as Express.Multer.File;

            const result = await diskStorageService.upload(file);

            expect(result).toEqual({
                originalName: "agreement.pdf",
                storedName: "generated-id.pdf",
                mimeType: "application/pdf",
                size: 1024,
                storageProvider: "disk",
                storageKey,
            });
        });

        it("should reject files without a disk path", async () => {
            const file = {
                originalname: "agreement.pdf",
                filename: "generated-id.pdf",
                mimetype: "application/pdf",
                size: 1024,
            } as Express.Multer.File;

            await expect(
                diskStorageService.upload(file),
            ).rejects.toThrow(
                "Disk storage requires a file saved by Multer diskStorage.",
            );
        });
    });

    describe("download", () => {
        it("should read a file from the upload directory", async () => {
            const expectedBuffer = Buffer.from("sample PDF content");

            const readFileSpy = vi
                .spyOn(fs, "readFile")
                .mockResolvedValue(expectedBuffer);

            const result = await diskStorageService.download(storageKey);

            expect(result).toBe(expectedBuffer);
            expect(readFileSpy).toHaveBeenCalledWith(
                path.resolve(storageKey),
            );
        });

        it("should reject paths outside the upload directory", async () => {
            await expect(
                diskStorageService.download(
                    path.resolve(uploadRoot, "../outside.pdf"),
                ),
            ).rejects.toThrow(
                "Invalid rental agreement storage path.",
            );
        });
    });

    describe("delete", () => {
        it("should delete a file from the upload directory", async () => {
            const unlinkSpy = vi
                .spyOn(fs, "unlink")
                .mockResolvedValue(undefined);

            await diskStorageService.delete(storageKey);

            expect(unlinkSpy).toHaveBeenCalledWith(
                path.resolve(storageKey),
            );
        });

        it("should reject paths outside the upload directory", async () => {
            await expect(
                diskStorageService.delete(
                    path.resolve(uploadRoot, "../outside.pdf"),
                ),
            ).rejects.toThrow(
                "Invalid rental agreement storage path.",
            );
        });
    });
});
