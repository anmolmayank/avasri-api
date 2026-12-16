
import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";

/**
 * Shared S3 client.
 *
 * When S3_ENDPOINT is configured, the client connects to our
 * local AWS Emulator.
 *
 * When S3_ENDPOINT is undefined, the SDK connects to real AWS S3.
 *
 * Credentials are resolved through the AWS SDK's default
 * credential provider chain. We do not hardcode credentials.
 */
export const s3Client = new S3Client({
  region: env.awsRegion,

  // Custom endpoint is used for local AWS Emulator.
  // Real AWS S3 uses its standard endpoint when this is undefined.
  ...(env.s3Endpoint && {
    endpoint: env.s3Endpoint,
  }),

  // Use path-style addressing for the local emulator.
  // Real AWS S3 uses virtual-hosted-style addressing.
  forcePathStyle: Boolean(env.s3Endpoint),
});

/**
 * Centralized bucket configuration.
 */
export const s3BucketName = env.s3BucketName;
