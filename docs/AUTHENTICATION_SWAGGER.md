# Avasri Authentication API — Swagger documentation

Swagger UI is already mounted by the Express application at:

```text
http://localhost:3000/api-docs
```

The API document uses the `/api/v1` server prefix. The Authentication section now documents:

| Method | Endpoint | Purpose | Access |
|---|---|---|---|
| POST | `/api/v1/auth/login` | Existing Owner/Tenant login | Public |
| GET | `/api/v1/auth/me` | Current Owner/Tenant identity and property memberships | Bearer JWT |
| POST | `/api/v1/auth/admin/login` | Platform Admin login | Public; active `platform_admin` account only |
| GET | `/api/v1/auth/admin/me` | Current Platform Admin identity | Bearer JWT + Platform Admin role |
| POST | `/api/v1/auth/admin/password/change` | Change the authenticated Admin's own password | Bearer JWT + Platform Admin role |

## Using the Authorize control

1. Call the relevant login endpoint with your own test account credentials.
2. Copy the `data.accessToken` value from the successful response.
3. Select **Authorize** in Swagger UI and paste the token value only. Do not prepend `Bearer `; the OpenAPI HTTP bearer scheme adds it.
4. Execute the protected endpoint.

## Password-change security contract

`POST /api/v1/auth/admin/password/change` accepts only `currentPassword` and `newPassword`. It does not accept a user ID or email. The API derives the account identity from the validated JWT, requires active Platform Admin access, and changes only that account's password. The new password must be at least 12 characters and no more than 72 UTF-8 bytes, and must differ from the current password. A successful password change revokes all sessions and the caller must sign in again. No email is sent.

## Scope

This patch documents the Authentication section and the newly introduced Platform Admin authentication/password-change endpoints. It does not change endpoint behavior and does not add OpenAPI annotations for the other API modules.
