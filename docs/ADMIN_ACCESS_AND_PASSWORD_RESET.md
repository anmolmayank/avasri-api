# Avasri Platform Admin Access and Password Recovery

This change adds a **global platform-admin identity** to the existing `avasri-api` backend. It does not create a second API, database, or user collection.

## 1. Authorization model

Avasri now has two distinct authorization concepts:

- `PropertyMembership.role`: `owner` or `tenant`, scoped to one property.
- `User.platformRole`: `platform_admin`, a global application-level privilege.

An Owner or Tenant membership does **not** grant Admin access. The Admin application calls the dedicated `/auth/admin/*` routes. The existing `/auth/login` and `/auth/me` contracts remain in place for `avasri-web`.

The `platformRole` field is not accepted by public registration or property membership update requests. The first Platform Admin is provisioned only through an operator-controlled backend CLI command.

## 2. Add the bootstrap script to the existing package.json

From the `avasri-api` repository root, run:

```bash
npm pkg set 'scripts.bootstrap:admin=tsx src/scripts/bootstrap-admin.ts'
```

This adds one script without replacing the rest of your existing `package.json` scripts or dependencies.

## 3. Configure the existing backend .env

Append these settings to your existing `.env`; do not replace MongoDB, JWT, CORS, or other existing values:

```dotenv
# Trusted base URL used to build password-reset links.
ADMIN_APP_BASE_URL=http://localhost:3001

# Optional in local development. If either is missing, the API prints the reset
# link to its terminal. Never use that fallback in production.
RESEND_API_KEY=
EMAIL_FROM=
```

For production, set:

```dotenv
ADMIN_APP_BASE_URL=https://admin.your-domain.example
RESEND_API_KEY=your_resend_api_key
EMAIL_FROM=Avasri Admin <verified-sender@your-domain.example>
```

The sender must be verified with your transactional email provider. Keep `RESEND_API_KEY` only in the backend environment. Never add it to Next.js `NEXT_PUBLIC_*` variables or commit it.

Keep your existing CORS entries, including both frontends:

```dotenv
CLIENT_URL=http://localhost:5173
CLIENT_URLS=http://localhost:5173,http://localhost:3001
```

The source patch retains the multi-origin CORS behavior that is already working for the two local frontends.

## 4. Provision the first Platform Admin

The bootstrap command refuses to run if a `platform_admin` already exists. It can either create a new Admin identity or explicitly promote an existing user account matching `ADMIN_EMAIL`.

On macOS zsh, prompt for the password without placing its value in the shell command history:

```zsh
read "ADMIN_EMAIL?Admin email: "
read "ADMIN_NAME?Admin display name: "
read -s "ADMIN_PASSWORD?Initial Admin password: "
echo
export ADMIN_EMAIL ADMIN_NAME ADMIN_PASSWORD
npm run bootstrap:admin
unset ADMIN_EMAIL ADMIN_NAME ADMIN_PASSWORD
```

The password must be at least 12 characters and no more than 72 UTF-8 bytes (the backend uses bcrypt).

**Promotion warning:** if `ADMIN_EMAIL` matches an existing Owner/Tenant identity, the CLI explicitly promotes that same identity to global `platform_admin`, marks it active, sets the supplied password, and increments its token version (signing out its old sessions). If you want a separate platform-admin identity, use a different email address. The property memberships of an existing account are not deleted.

Do not put Admin provisioning behind public registration. The bootstrap script is a one-time, operator-controlled route to establish the initial Admin. Provisioning additional Admins should be implemented later as a separately authorized and audited Admin-management workflow.

## 5. Admin authentication endpoints

All routes are under `/api/v1`:

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/admin/login` | Public, rate-limited | Authenticates only active `platform_admin` identities |
| `GET` | `/auth/admin/me` | Bearer token + persisted Admin role | Restores/revalidates an Admin session |
| `POST` | `/auth/admin/password/forgot` | Public, rate-limited | Requests an Admin password-reset email |
| `POST` | `/auth/admin/password/reset` | Public, rate-limited, one-time token | Changes the password and revokes old JWTs |

The existing `/auth/login` and `/auth/me` routes remain the Owner/Tenant authentication interface used by the Vite application.

Any future Admin data endpoint must include both the ordinary JWT authentication middleware and `requirePlatformAdmin`. Client-side route guards are for user experience only and are never the security boundary.

## 6. Password-reset behavior

1. The API always returns a generic response whether the email belongs to an active Admin or not.
2. For an active Admin, it generates a cryptographically random token, stores only its SHA-256 digest, and emails the raw token in a link.
3. The token expires after 15 minutes and is consumed atomically, so it can only be used once.
4. Email delivery is dispatched asynchronously after the token is stored. If delivery fails, only that token digest is deleted. The public response uses one generic message and a minimum response-time floor.
5. A successful reset bcrypt-hashes the new password and increments `authTokenVersion`.
6. The authentication middleware compares the JWT's version with the persisted account version. Previously issued tokens are rejected after the reset.

In local development, if Resend is not configured, the reset link is printed to the Node API terminal for testing. This is development-only behavior. In production, missing email configuration is treated as a delivery failure and the raw reset URL is never logged.

The Admin reset page uses `no-referrer`, is rendered dynamically, and removes the token from the visible browser URL after the first render. Production reverse-proxy/access logs should also redact the `token` query parameter.

## 7. Rate limiting and production hardening

The patch includes process-local rate limits for Admin login, forgot-password, and reset-password endpoints. This is suitable for local development and a single Node process. Before running multiple API instances in production, replace the in-memory store with a shared Redis/API-gateway rate limiter. Email dispatch is also process-local in this first increment; before production, move password-reset email delivery to a durable outbox or queue (for example SQS) so an API restart cannot drop a queued email.

The browser token in this initial integration is namespaced in `localStorage` so it does not overwrite the Vite application's token. This is a compatibility measure, not a final production session design. Before production, evaluate HttpOnly/Secure/SameSite cookies and a backend-for-frontend session architecture. Password-reset links and all authenticated production traffic must use HTTPS.

## 8. Verification

After applying the overlay and adding the npm script:

```bash
npm run typecheck
npm run lint
npm run test:run
npm run check
```

Manual checks:

- An active `platform_admin` can sign in to `avasri-admin`.
- An Owner-only account is rejected by `/auth/admin/login` even with a correct password.
- A Tenant-only account is rejected in the same way.
- Removing/disabling the platform role causes `/auth/admin/me` to reject the session.
- Forgot-password returns the same public message for known and unknown email addresses.
- A reset token works once, expires, and cannot be reused.
- A password reset invalidates previously issued JWTs.
- Existing Owner/Tenant login and APIs in `avasri-web` continue to work.
