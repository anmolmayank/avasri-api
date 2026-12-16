
import { beforeEach, describe, expect, it, vi } from "vitest";

// Keep this value aligned with S3_BUCKET_NAME in GitHub Actions.
const TEST_S3_BUCKET = "avasri-property-documents";

// Create the mock before importing the S3 adapter.
const { mockSend } = vi.hoisted(() => ({
  mockSend: vi.fn(),
}));

// Mock AWS SDK so tests don't make real network requests.
vi.mock("@aws-sdk/client-s3", () => {
  class S3Client {
    send = mockSend;
  }

  class PutObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }

  class GetObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }

  class DeleteObjectCommand {
    constructor(public input: Record<string, unknown>) {}
  }

  return {
    S3Client,
    PutObjectCommand,
    GetObjectCommand,
    DeleteObjectCommand,
  };
});

import s3StorageService from "../../services/storage/s3-storage.service.js";

// A sample Multer file representing an uploaded PDF.
const createMockFile = (
  overrides: Partial<Express.Multer.File> = {},
): Express.Multer.File =>
  ({
    originalname: "rental-agreement.pdf",
    filename: "",
    mimetype: "application/pdf",
    size: 1024,
    buffer: Buffer.from("sample rental agreement"),
    ...overrides,
  }) as Express.Multer.File;

describe("S3StorageService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("upload", () => {
    it("should upload a file and return storage metadata", async () => {
      mockSend.mockResolvedValue({});

      const file = createMockFile();

      const result = await s3StorageService.upload(file);

      expect(mockSend).toHaveBeenCalledTimes(1);

      const command = mockSend.mock.calls[0][0];

      expect(command.input).toMatchObject({
        Bucket: TEST_S3_BUCKET,
        Body: file.buffer,
        ContentType: "application/pdf",
        ContentLength: file.size,
      });

      expect(result).toMatchObject({
        originalName: "rental-agreement.pdf",
        mimeType: "application/pdf",
        size: 1024,
        storageProvider: "s3",
      });

      expect(result.storedName).toMatch(
        /^[0-9a-f-]+\.pdf$/i,
      );

      expect(result.storageKey).toBe(
        `rental-agreements/${result.storedName}`,
      );
    });

    it("should reject upload when the file buffer is missing", async () => {
      const file = createMockFile({
        buffer: undefined,
      });

      await expect(
        s3StorageService.upload(file),
      ).rejects.toThrow("File buffer is missing for S3 upload.");

      expect(mockSend).not.toHaveBeenCalled();
    });

    it("should propagate an S3 upload error", async () => {
      mockSend.mockRejectedValue(new Error("S3 upload failed"));

      await expect(
        s3StorageService.upload(createMockFile()),
      ).rejects.toThrow("S3 upload failed");
    });
  });

  describe("download", () => {
    it("should download a file and return a Buffer", async () => {
      const fileContent = Buffer.from("sample rental agreement");

      mockSend.mockResolvedValue({
        Body: {
          transformToByteArray: vi.fn().mockResolvedValue(
            new Uint8Array(fileContent),
          ),
        },
      });

      const result = await s3StorageService.download(
        "rental-agreements/sample.pdf",
      );

      expect(mockSend).toHaveBeenCalledTimes(1);

      const command = mockSend.mock.calls[0][0];

      expect(command.input).toEqual({
        Bucket: TEST_S3_BUCKET,
        Key: "rental-agreements/sample.pdf",
      });

      expect(Buffer.isBuffer(result)).toBe(true);
      expect(result.equals(fileContent)).toBe(true);
    });

    it("should reject when the S3 response has no body", async () => {
      mockSend.mockResolvedValue({
        Body: undefined,
      });

      await expect(
        s3StorageService.download("rental-agreements/missing.pdf"),
      ).rejects.toThrow("S3 object has no response body.");
    });

    it("should propagate an S3 download error", async () => {
      mockSend.mockRejectedValue(new Error("S3 download failed"));

      await expect(
        s3StorageService.download("rental-agreements/sample.pdf"),
      ).rejects.toThrow("S3 download failed");
    });
  });

  describe("delete", () => {
    it("should delete an object from S3", async () => {
      mockSend.mockResolvedValue({});

      await expect(
        s3StorageService.delete("rental-agreements/sample.pdf"),
      ).resolves.toBeUndefined();

      expect(mockSend).toHaveBeenCalledTimes(1);

      const command = mockSend.mock.calls[0][0];

      expect(command.input).toEqual({
        Bucket: TEST_S3_BUCKET,
        Key: "rental-agreements/sample.pdf",
      });
    });

    it("should propagate an S3 deletion error", async () => {
      mockSend.mockRejectedValue(new Error("S3 delete failed"));

      await expect(
        s3StorageService.delete("rental-agreements/sample.pdf"),
      ).rejects.toThrow("S3 delete failed");
    });
  });
});
