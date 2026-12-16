
import { randomUUID } from "node:crypto";
import { extname, basename } from "node:path";

import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";

import { s3BucketName, s3Client } from "../../config/s3.js";
import type {
  StoredFile,
  StorageService,
} from "./storage.interface.js";

/**
 * Returns the configured bucket name.
 * The environment configuration requires this value
 * whenever S3 is the selected storage provider.
 */
const getBucketName = (): string => {
  if (!s3BucketName) {
    throw new Error("S3 bucket name is not configured.");
  }

  return s3BucketName;
};

class S3StorageService implements StorageService {
  /**
   * Uploads the file buffer to S3.
   *
   * Multer uses memoryStorage() when S3 is selected,
   * so the uploaded file is available in file.buffer.
   */
  async upload(file: Express.Multer.File): Promise<StoredFile> {
    if (!file.buffer) {
      throw new Error("File buffer is missing for S3 upload.");
    }

    const extension = extname(file.originalname).toLowerCase();
    const storedName = `${randomUUID()}${extension}`;

    // Keep files organized under a dedicated S3 prefix.
    const storageKey = `rental-agreements/${storedName}`;

    await s3Client.send(
      new PutObjectCommand({
        Bucket: getBucketName(),
        Key: storageKey,
        Body: file.buffer,
        ContentType: file.mimetype,
        ContentLength: file.size,
      }),
    );

    return {
      originalName: basename(file.originalname),
      storedName,
      mimeType: file.mimetype,
      size: file.size,
      storageProvider: "s3",
      storageKey,
    };
  }

  /**
   * Downloads an object from S3 and returns its contents
   * as a Node.js Buffer.
   */
  async download(storageKey: string): Promise<Buffer> {
    const response = await s3Client.send(
      new GetObjectCommand({
        Bucket: getBucketName(),
        Key: storageKey,
      }),
    );

    if (!response.Body) {
      throw new Error("S3 object has no response body.");
    }

    const fileBytes = await response.Body.transformToByteArray();

    return Buffer.from(fileBytes);
  }

  /**
   * Deletes an object from S3 using its storage key.
   */
  async delete(storageKey: string): Promise<void> {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: getBucketName(),
        Key: storageKey,
      }),
    );
  }
}

export default new S3StorageService();
