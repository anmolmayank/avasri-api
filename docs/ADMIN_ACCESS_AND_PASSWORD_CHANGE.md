# Avasri Platform Admin access and own-password change

## Authorization model

- `PropertyMembership.role` (`owner` or `tenant`) is scoped to one property.
- `User.platformRole` (`platform_admin`) is a global application privilege.
- Only an active `platform_admin` may sign in to `avasri-admin`.
- Admin self-service password change is available only after login, inside the protected Admin workspace.

Public registration and property-membership management never assign `platformRole`. The first Admin is provisioned only through the operator-controlled `bootstrap:admin` CLI.

## Admin authentication endpoints

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/admin/login` | Public, rate-limited | Authenticate active global Admin account |
| `GET` | `/api/v1/auth/admin/me` | Bearer JWT + persisted Admin role | Restore/revalidate Admin session |
| `POST` | `/api/v1/auth/admin/password/change` | Authenticated active Admin | Change the caller's own password |

The password-change body accepts only `currentPassword` and `newPassword`. It does not accept a user ID or email. The account ID is derived exclusively from the verified JWT loaded by the authentication middleware.

## Own-password change behavior

1. The Admin opens **Account security** inside the authenticated dashboard.
2. They enter their current password, new password, and confirmation.
3. The browser sends only the current and new password to the Node API.
4. The API reloads the persisted Admin account and verifies its current password with bcrypt.
5. The API rejects a new password that matches the current password.
6. The API hashes the new password and increments `authTokenVersion`.
7. All previously issued tokens are invalidated. The current browser session is cleared and the Admin must sign in again.

New passwords must contain at least 12 characters and no more than 72 UTF-8 bytes because this backend uses bcrypt. Password confirmation is a frontend usability check; the backend validates the actual password change.

## No email or public recovery

This implementation deliberately does not send email and does not provide public forgot-password or token-based password-reset flows. The login screen has no Forgot Password link. The password-change UI is only available inside the protected Admin workspace.

If an Admin loses access to the current password, recovery must be handled out-of-band by an authorized operator using an audited, controlled process. Do not add a public endpoint that allows an unauthenticated caller to set another account's password.

## Security requirements

- Always use `authenticate` followed by `requirePlatformAdmin` on Admin-only routes.
- Never accept a target user ID from the client for this self-service operation.
- Rate-limit repeated password-change attempts.
- Do not log passwords or authorization headers.
- The endpoint uses `Cache-Control: no-store`.
- The frontend clears its namespaced Admin token after a successful password change because the backend revokes all existing JWT versions.
- Keep the existing Owner/Tenant `/auth/login` and `/auth/me` behavior unchanged.

## First Admin provisioning

The existing `bootstrap:admin` script remains the controlled initial provisioning path. It is not exposed through public HTTP or the Admin UI.

## Verification

Run from the API root:

```bash
npm run typecheck
npm run lint
npm run test:run
npm run check
```

Manual checks:

- Active `platform_admin` can sign in.
- Owner/Tenant accounts cannot sign in to the Admin app.
- Unauthenticated callers receive 401 from the password-change endpoint.
- Authenticated Owner/Tenant callers receive 403 from the password-change endpoint.
- Admin cannot change password with an incorrect current password.
- The new password cannot equal the current password.
- Successful change invalidates all previously issued tokens and requires a new login.
- Existing Vite authentication continues to work unchanged.
