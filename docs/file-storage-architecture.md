# Avasri – Configurable File Storage Implementation

**Technical Implementation Document**

| Document detail | Value |
|---|---|
| Project | Avasri – Intelligent Property Management |
| Component | Backend File Storage |
| Primary feature | Rental Agreement Storage |
| Backend | Node.js, Express, TypeScript |
| Storage providers | Local Disk and AWS S3 |
| Local cloud environment | AWS Emulator |
| Status | Implemented and locally validated |

---

## 1. Overview

Avasri previously relied on local filesystem storage for tenant rental agreements. This implementation introduces a configurable, provider-based storage architecture that supports both local disk storage and Amazon S3.

The objective is to make file storage independent of tenant business logic, allowing the application to switch storage providers through environment configuration without changing the existing REST API contracts.

The implementation also introduces an AWS Emulator-based local development environment, allowing S3 workflows to be tested without requiring a live AWS account or cloud subscription.

### Key objectives

- Support local disk and AWS S3 storage.
- Select the storage provider through environment configuration.
- Keep storage operations independent of tenant business logic.
- Preserve existing rental agreement REST endpoints.
- Maintain compatibility with previously stored disk-based agreements.
- Support upload, download, replacement and deletion.
- Enable local S3 integration testing through AWS Emulator.
- Keep the architecture extensible for future providers such as Azure Blob Storage.

---

## 2. Architecture

The implementation follows the Storage Adapter pattern.

The tenant service communicates with a common storage interface rather than directly interacting with the filesystem or AWS SDK.

### High-level architecture

```mermaid
flowchart TD
    A[Owner / Tenant Client] --> B[Express REST API]
    B --> C[Tenant Controller]
    C --> D[Tenant Service]
    D --> E[Storage Interface]
    E --> F{Storage Factory}
    F --> G[Disk Storage Adapter]
    F --> H[S3 Storage Adapter]
    G --> I[Local File System]
    H --> J[AWS SDK]
    J --> K[AWS S3]
    J --> L[AWS Emulator]
```

### Component responsibilities

| Component | Responsibility |
|---|---|
| Tenant Controller | Handles HTTP requests and responses |
| Tenant Service | Manages tenant agreement business logic |
| Storage Interface | Defines common storage operations |
| Storage Factory | Selects the configured storage provider |
| Disk Adapter | Handles filesystem operations |
| S3 Adapter | Handles AWS S3 object operations |
| Multer Configuration | Handles incoming multipart file uploads |
| AWS SDK | Communicates with S3-compatible endpoints |

### Design principle

The tenant service should not need to know whether a file is stored on disk or in S3.

It should only interact with the storage interface.

This separation allows additional storage providers to be introduced without rewriting tenant business logic.

---

## 3. Project Structure

The relevant API implementation is organized as follows:

```text
avasri-api/
│
├── src/
│   ├── config/
│   │   ├── env.ts
│   │   ├── multer.ts
│   │   └── s3.ts
│   │
│   ├── controllers/
│   │   └── tenant.controller.ts
│   │
│   ├── models/
│   │   └── tenant.model.ts
│   │
│   ├── repositories/
│   │   └── tenant.repository.ts
│   │
│   ├── services/
│   │   ├── storage/
│   │   │   ├── storage.interface.ts
│   │   │   ├── storage.factory.ts
│   │   │   ├── disk-storage.service.ts
│   │   │   └── s3-storage.service.ts
│   │   │
│   │   └── tenant.service.ts
│   │
│   └── tests/
│       └── services/
│           └── tenant.service.test.ts
│
└── .env
```

Infrastructure scripts are maintained separately in the `avasri-infrastructure` repository.

This keeps application code and infrastructure management responsibilities separate.

---

## 4. Storage Interface

The storage interface defines the operations that every storage provider must implement.

Conceptually, it exposes three operations:

```typescript
export interface StorageService {
  upload(file: Express.Multer.File): Promise<StoredFile>;

  download(storageKey: string): Promise<Buffer>;

  delete(storageKey: string): Promise<void>;
}
```

The `StoredFile` metadata contains:

```typescript
export interface StoredFile {
  originalName: string;
  storedName: string;
  mimeType: string;
  size: number;
  storageProvider: StorageProvider;
  storageKey: string;
}
```

The interface provides a common contract for both disk and S3 adapters.

### Why use an interface?

Without an abstraction, tenant services would need provider-specific conditions throughout the business logic.

For example:

```typescript
if (provider === "s3") {
  // S3 upload
} else {
  // Local filesystem upload
}
```

Repeating such conditions across upload, download and deletion creates unnecessary coupling.

The storage interface moves provider-specific responsibilities into their respective adapters.

---

## 5. Storage Provider Selection

The active provider is controlled using the `FILE_STORAGE_PROVIDER` environment variable.

Supported values:

- `disk`
- `s3`

The storage factory selects the implementation during application startup.

Conceptual flow:

```typescript
switch (provider) {
  case "disk":
    return diskStorageService;

  case "s3":
    return s3StorageService;

  default:
    throw new Error("Unsupported storage provider");
}
```

The selected provider is initialized once and reused by the application.

**Important:** Changing the storage provider requires restarting the API.

The configuration controls where new uploads are stored. Existing documents retain their recorded storage provider so that they can still be downloaded or deleted from their original location.

---

## 6. Multer Configuration

Multer handles incoming rental agreement uploads.

The implementation selects the appropriate Multer storage engine based on the configured provider.

| Provider | Multer storage | File handling |
|---|---|---|
| Disk | diskStorage | Writes the incoming file to local storage |
| S3 | memoryStorage | Keeps the incoming file in memory for S3 upload |

### Why memory storage for S3?

The S3 adapter receives the uploaded file buffer and sends it through the AWS SDK.

This avoids creating an unnecessary local temporary file before uploading to S3.

Existing PDF validation and upload size restrictions are retained.

The rental agreement upload accepts PDF files with a maximum size of 10 MB.

---

## 7. Disk Storage Adapter

The disk adapter handles local filesystem operations.

Responsibilities:

- Store uploaded documents locally.
- Generate and maintain storage metadata.
- Read files for download.
- Delete stored files.
- Validate resolved paths to prevent path traversal.

Disk storage remains useful for local development and environments where filesystem storage is preferred.

The implementation also supports legacy rental agreements that contain a disk path but do not have the newer `storageProvider` metadata.

For these legacy records, the application resolves the provider as `disk`.

---

## 8. AWS S3 Storage Adapter

The S3 adapter uses the AWS SDK for JavaScript.

The following AWS SDK operations are used:

| Operation | AWS SDK command |
|---|---|
| Upload | `PutObjectCommand` |
| Download | `GetObjectCommand` |
| Delete | `DeleteObjectCommand` |

### Object key structure

Uploaded documents are stored under:

```text
rental-agreements/
    generated-object-key.pdf
```

The application generates unique object keys rather than relying on the original filename.

This reduces the risk of filename collisions.

### S3 client configuration

The S3 client is configured using the application environment.

For local AWS Emulator development, the endpoint is supplied explicitly and path-style addressing is enabled.

For actual AWS deployment, the endpoint can be omitted so that the SDK uses the standard AWS S3 endpoint.

### Credentials

The AWS SDK uses its default credential provider chain.

Credentials are not hardcoded in the application source code.

---

## 9. MongoDB Metadata Changes

The tenant rental agreement model has been extended to support multiple storage providers.

The agreement metadata includes:

| Field | Purpose |
|---|---|
| `originalName` | Original uploaded filename |
| `storedName` | Stored/generated filename |
| `mimeType` | File content type |
| `size` | File size in bytes |
| `path` | Legacy local disk path |
| `storageProvider` | Provider used to store the document |
| `storageKey` | Provider-specific storage identifier |
| `uploadedAt` | Upload timestamp |

### Backward compatibility

Existing rental agreement documents may contain only the legacy `path` field.

The updated implementation treats records without `storageProvider` as disk-based records.

This avoids requiring all existing documents to be migrated immediately.

### Data isolation

The existing tenant and property relationship checks are retained.

Agreement operations continue to use tenant and property context to prevent cross-property access.

---

## 10. Rental Agreement Workflows

### 10.1 Upload

```mermaid
sequenceDiagram
    participant Owner
    participant API
    participant TenantService
    participant Storage
    participant S3 as S3
    participant DB as MongoDB

    Owner->>API: Upload PDF
    API->>API: Authenticate and validate
    API->>TenantService: Upload agreement
    TenantService->>Storage: Upload file
    Storage->>S3: PutObject
    S3-->>Storage: Upload successful
    Storage-->>TenantService: Return storage metadata
    TenantService->>DB: Save agreement metadata
    DB-->>TenantService: Updated tenant
    TenantService-->>API: Success
    API-->>Owner: Upload response
```

The upload workflow:

1. Authenticate the owner.
2. Resolve property context.
3. Validate the tenant and uploaded PDF.
4. Pass the file to the configured storage provider.
5. Receive storage metadata.
6. Save agreement metadata in MongoDB.
7. Clean up the previous agreement after successful replacement.
8. Return the response.

If the database update fails after a successful file upload, the implementation attempts to remove the newly uploaded file.

### 10.2 Download

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant TenantService
    participant Storage

    Client->>API: Download agreement
    API->>TenantService: Request agreement
    TenantService->>TenantService: Resolve recorded provider
    TenantService->>Storage: Download using storage key
    Storage-->>TenantService: File buffer
    TenantService-->>API: Agreement metadata and buffer
    API-->>Client: PDF attachment
```

The download workflow:

1. Authenticate and authorize the request.
2. Resolve the tenant and agreement metadata.
3. Determine the original storage provider.
4. Retrieve the file using its storage key or legacy disk path.
5. Return the file as an attachment.
6. Set appropriate response headers.

The original filename is preserved for the downloaded document.

### 10.3 Delete

The deletion workflow:

1. Authenticate and authorize the owner.
2. Resolve the tenant agreement.
3. Remove the agreement metadata from MongoDB.
4. Resolve the recorded storage provider.
5. Attempt to delete the corresponding physical file or S3 object.

The implementation performs best-effort physical file cleanup.

A cleanup failure can leave an orphaned object, so retryable cleanup is recommended for production.

### 10.4 Replace agreement

When an existing agreement is replaced:

1. Upload the new document.
2. Update MongoDB with the new metadata.
3. Attempt to remove the previous document.
4. If the database update fails, attempt to remove the newly uploaded document.

This ordering avoids deleting the old document before the new agreement has been persisted.

---

## 11. API Endpoints

The existing REST API contracts are retained.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/v1/tenants/:tenantId/agreement` | Upload or replace agreement |
| GET | `/api/v1/tenants/:tenantId/agreement` | Owner downloads agreement |
| DELETE | `/api/v1/tenants/:tenantId/agreement` | Delete agreement |
| GET | `/api/v1/tenants/me/agreement` | Tenant downloads own agreement |

### Upload request

```http
POST /api/v1/tenants/{tenantId}/agreement
Authorization: Bearer <owner-token>
Content-Type: multipart/form-data
```

Form-data:

| Key | Type |
|---|---|
| `agreement` | File |

The upload field name is `agreement`.

The existing frontend does not need a provider-specific endpoint or request format.

---

## 12. Environment Configuration

### Application configuration

For local AWS Emulator development:

```env
FILE_STORAGE_PROVIDER=s3

AWS_REGION=us-east-1
S3_BUCKET_NAME=avasri-property-documents
S3_ENDPOINT=https://127.0.0.1:9297
```

For local disk storage:

```env
FILE_STORAGE_PROVIDER=disk
```

### AWS Emulator configuration

The emulator configuration is maintained in the separate `avasri-infrastructure` repository.

The configuration script exports the required AWS environment variables, including:

```bash
AWS_ENDPOINT_URL
AWS_SHARED_CREDENTIALS_FILE
AWS_CONFIG_FILE
AWS_CA_BUNDLE
AWS_EC2_METADATA_DISABLED
AWS_DISABLE_HOST_PREFIX_INJECTION
AWS_REGION
AWS_DEFAULT_REGION
```

The actual credentials and CA certificate are maintained outside the application repository.

### Node.js certificate trust

The API terminal must also configure Node.js to trust the emulator CA certificate:

```bash
export NODE_EXTRA_CA_CERTS="$HOME/.aws/emulator/9297/ca.pem"
```

Do not disable TLS certificate validation.

---

## 13. AWS Emulator Setup and Execution

The emulator is managed through the infrastructure repository.

### Start the emulator

From the infrastructure repository:

```bash
./scripts/start-aws-emulator.sh
```

### Configure AWS CLI

```bash
source ./scripts/configure-aws-emulator.sh
```

### Verify AWS credentials

```bash
aws sts get-caller-identity
```

The emulator should return the local account:

```text
000000000000
```

### Verify the S3 bucket

```bash
aws s3 ls
```

Expected bucket:

```text
avasri-property-documents
```

Create it if necessary:

```bash
aws s3 mb s3://avasri-property-documents
```

### Start the API

Because the infrastructure and API repositories are in separate folders, source the configuration script using its absolute path from the API terminal:

```bash
source "/absolute/path/to/avasri-infrastructure/scripts/configure-aws-emulator.sh"
```

Then configure Node.js certificate trust:

```bash
export NODE_EXTRA_CA_CERTS="$HOME/.aws/emulator/9297/ca.pem"
```

Start the API:

```bash
npm run dev
```

**Important:** Environment variables configured in one terminal are not automatically available in another terminal. The API terminal must load the emulator configuration independently.

### Verify uploaded objects

```bash
aws s3 ls s3://avasri-property-documents --recursive
```

Uploaded rental agreements should appear under:

```text
rental-agreements/
```

### Emulator limitation

The local emulator's resources are in-memory in the current setup. Restarting it can remove previously created buckets and objects.

Create the bucket again and re-upload test documents when necessary.

---

## 14. Testing Strategy

The implementation includes tenant service unit tests and local AWS Emulator integration testing.

### Unit testing

The tenant service tests cover:

- Property-scoped tenant operations.
- Uploading S3 agreement metadata.
- Handling missing tenants.
- Upload failure handling.
- Cleanup of newly uploaded files when database updates fail.
- Cleanup of previous disk agreements.
- Legacy disk agreement downloads.
- S3 agreement downloads.
- Missing agreement handling.
- S3 agreement deletion.
- Preventing file deletion when metadata removal fails.
- Tenant deletion and storage cleanup.
- Hiding storage-specific fields from tenant profile responses.

### Integration testing

The local AWS Emulator workflow was validated for:

| Test | Result |
|---|---|
| Emulator startup | Passed |
| AWS CLI authentication | Passed |
| AWS SDK credential discovery | Passed |
| S3 bucket access | Passed |
| Rental agreement upload | Passed |
| Rental agreement download | Passed |
| Rental agreement deletion | Passed |

The implementation's TypeScript, lint and unit test checks were also confirmed passing.

### Recommended regression testing

Before release, verify both providers independently:

- Set `FILE_STORAGE_PROVIDER=disk`.
- Restart the API.
- Test upload, download, replacement and deletion.
- Set `FILE_STORAGE_PROVIDER=s3`.
- Restart the API.
- Repeat the same operations.

Also verify that legacy disk documents remain downloadable after switching the configured provider to S3.

---

## 15. Error Handling and Operational Considerations

### Credential discovery failure

Error:

```text
Could not load credentials from any providers
```

Cause:

The AWS SDK cannot discover credentials in the API process environment.

Resolution:

Source the AWS Emulator configuration script in the same terminal used to start the API.

### Certificate errors

Cause:

Node.js does not trust the local emulator certificate.

Resolution:

Configure `NODE_EXTRA_CA_CERTS` with the emulator CA certificate before starting the API.

### Missing S3 bucket

Cause:

The bucket has not been created or was lost after an emulator restart.

Resolution:

```bash
aws s3 mb s3://avasri-property-documents
```

### Storage cleanup failures

The current implementation uses best-effort cleanup.

A failed physical deletion may leave an orphaned file or S3 object even if the database operation has succeeded.

Production systems should introduce retryable cleanup processing.

---

## 16. Security Considerations

The implementation retains the existing authentication and authorization boundaries.

Important security controls include:

- Owner authorization for agreement upload, replacement and deletion.
- Tenant authorization for downloading their own agreement.
- Property-scoped tenant lookup.
- PDF file validation.
- Upload size limits.
- Generated object keys.
- No exposure of internal storage paths or storage keys in tenant profile responses.
- No hardcoded AWS credentials.
- HTTPS certificate validation for the emulator.
- Private attachment responses with appropriate cache-control headers.

For production deployment, S3 access should use a least-privilege IAM role or equivalent workload identity.

The bucket should remain private, with access mediated by the backend.

---

## 17. Production Readiness and Future Improvements

The current implementation provides a working foundation, but the following improvements should be considered before production rollout.

### 17.1 Retryable file cleanup

Introduce a cleanup queue or transactional outbox pattern.

This will allow failed file deletions to be retried rather than relying only on best-effort cleanup.

### 17.2 Storage observability

Add structured logs for:

- Upload success and failure.
- Download success and failure.
- Delete success and failure.
- Provider selection.
- Object key and tenant reference.
- Storage operation duration.

Avoid logging credentials or sensitive document contents.

### 17.3 Storage lifecycle management

Consider S3 lifecycle policies for temporary documents, old versions and retention requirements.

### 17.4 Azure Blob Storage

The storage interface is designed to support additional providers.

An Azure Blob adapter could be introduced later:

```text
Storage Interface
    |
    +-- Disk Adapter
    |
    +-- S3 Adapter
    |
    +-- Azure Blob Adapter
```

The tenant service would continue using the same storage contract.

### 17.5 Migration strategy

If existing documents are eventually moved from disk to S3, introduce a controlled migration process that:

1. Identifies existing disk-based agreements.
2. Uploads each document to S3.
3. Verifies the uploaded object.
4. Updates MongoDB metadata.
5. Retains or removes the old file according to the migration policy.

Migration should be idempotent and recoverable.

---

## 18. Final Outcome

The Avasri backend now supports configurable file storage through a common storage abstraction.

The implementation provides:

- Disk and S3 storage adapters.
- Configuration-based provider selection.
- Backward compatibility with legacy disk documents.
- Shared tenant business logic.
- Existing REST API compatibility.
- AWS Emulator-based local S3 testing.
- Unit test coverage for storage-related tenant workflows.

**Architectural outcome:** File storage is now an independent infrastructure concern rather than a responsibility embedded in tenant business logic.

This provides a foundation for future cloud storage adoption without requiring changes to the existing tenant API or frontend workflows.

---

**Document scope:** This document describes the implemented rental agreement storage architecture and its local AWS Emulator validation. Production deployment, retryable cleanup, automated migration and additional cloud providers remain future enhancements.