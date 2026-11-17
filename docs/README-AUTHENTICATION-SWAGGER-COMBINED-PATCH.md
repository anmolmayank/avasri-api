# Avasri API – Authentication + Swagger combined patch

This combined overlay resolves the missing `adminChangePasswordRateLimiter` export and keeps the Authentication Swagger documentation aligned with the password-change implementation. It is intended for the existing `avasri-api` repository. It does not create a new backend or database.

## Why the startup error occurred

The Swagger route file imports `adminChangePasswordRateLimiter`. The installed `admin-rate-limit.middleware.ts` in your repository was from an older Admin auth implementation and exported the login/forgot/reset limiters instead. The route and middleware were from two different versions.

## Apply

1. Commit or back up the existing `avasri-api` repository.
2. From the parent folder that contains `avasri-api`, extract this ZIP and allow the files to overlay the existing folder.
3. In `avasri-api`, run the cleanup script to remove obsolete email-based password-reset files from the older implementation:

   ```bash
   bash REMOVE_OLD_EMAIL_PASSWORD_RESET_FILES.sh
   ```

4. Remove `ADMIN_APP_BASE_URL`, `RESEND_API_KEY`, and `EMAIL_FROM` from `.env` if they were previously added. Keep your database, JWT, and CORS variables.
5. Run checks:

   ```bash
   npm run typecheck
   npm run lint
   npm run test:run
   ```

6. Start the API and open `http://localhost:3000/api-docs`.

## What is included

- The own-password-change Admin authentication implementation, including the matching rate-limit exports.
- The Swagger/OpenAPI config and annotated Authentication routes.
- Existing Owner/Tenant login and `/me` routes remain part of the documented API.
- Platform Admin login, `/admin/me`, and authenticated own-password-change operation.
- No email delivery, no public forgot-password flow, and no reset-token flow.

Do not apply this over uncommitted work without reviewing the diff first. The patch is an overlay and does not include your `.env`, `package.json`, lockfile, or `node_modules`.
