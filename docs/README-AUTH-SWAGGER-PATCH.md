# Apply the Avasri Authentication Swagger patch

This is a small overlay for the existing `avasri-api` repository. It does not create a new API project or replace the Express application.

## Included files

- `src/config/swagger.ts` — Avasri OpenAPI metadata and request/response schemas.
- `src/routes/auth.routes.ts` — Swagger annotations for existing Owner/Tenant auth routes and the newer Platform Admin routes.
- `docs/AUTHENTICATION_SWAGGER.md` — usage and security notes.

## Apply

1. Commit or back up the current `avasri-api` repository.
2. Extract this ZIP into the existing `avasri-api` repository root, preserving the folder structure.
3. Do not replace `.env`, `package.json`, `package-lock.json`, or other project files.
4. Confirm these dependencies are already installed (they are present in the API package version this patch targets):

   ```bash
   npm ls swagger-jsdoc swagger-ui-express @types/swagger-jsdoc @types/swagger-ui-express
   ```

   If any are missing, install them using your project's existing package manager and commit the resulting lockfile.
5. Start the API and open `http://localhost:3000/api-docs`.
6. Run the usual checks:

   ```bash
   npm run typecheck
   npm run lint
   npm run test:run
   ```

## Important

`src/app.ts` must already mount Swagger UI at `/api-docs` and load `swaggerSpec` from `./config/swagger.js`. The current Avasri API baseline already does this. The API must also contain the Platform Admin auth route handlers and middleware from the own-password-change implementation; this patch documents those existing endpoints but does not implement them.
