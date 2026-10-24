# EstateFlow Property Management Backend

Node.js 24 + Express 5 + TypeScript + MongoDB API for property management, including tenant records, rental agreements, maintenance tickets, account onboarding, property-scoped access control, and a local AI integration through FastAPI and Ollama.

> **Breaking API contract change:** login and `/auth/me` no longer return a single global `user.role` or `user.tenantId`. They return `accountStatus` plus `memberships[]`. Update the frontend to consume this contract before deploying the new backend.
>
> The React frontend is maintained separately. A client-side role or selected property is never trusted by itself: the backend checks the authenticated account and an active membership for the requested property on every property-scoped API call.

## Architecture

```text
React application
       | Bearer JWT + X-Property-Id (property-scoped requests)
       v
Node.js + Express API (port 3000)
   |-- Users: identity and authentication only
   |-- Properties: managed properties
   |-- PropertyMemberships: user's role/access for each property
   |-- Tenants / rental agreements / maintenance tickets (property-scoped)
   |-- Chat HTTP client
       v
FastAPI AI microservice (port 8001) --> Ollama (port 11434)
                         |
                         +--> MongoDB activity logs (property-scoped)
```

The Node API follows **Routes → Middleware → Controllers → Services → Repositories → Models**. The React app calls Node; it should not call FastAPI or Ollama directly.

## Technology stack

| Area | Technology |
|---|---|
| API | Node.js 24, Express 5, TypeScript, ES modules |
| Database | MongoDB, Mongoose |
| Authentication | JWT, bcrypt |
| Validation | Zod |
| Agreements | Multer and local PDF storage |
| API docs / tests | Swagger UI, Vitest |
| AI integration | Python 3.11, FastAPI, Uvicorn, Ollama |

## Prerequisites and local setup

- Node.js/npm compatible with `package.json` and `package-lock.json`.
- A MongoDB database accessible through the configured Atlas/local connection.
- Python 3.11 and dependencies in `ai-microservice/requirements.txt` to use AI features.
- Ollama and the configured model downloaded to use local model responses.

Copy `.env.example` to `.env` and fill in real local values. Never commit `.env` or share its secrets in screenshots.

Node environment variables:

| Variable | Purpose |
|---|---|
| `PORT` | Express port (default `3000`) |
| `CLIENT_URL` | Allowed frontend origin for CORS |
| `NODE_ENV` | Runtime mode |
| `DB_USERNAME`, `DB_PASSWORD`, `DB_CLUSTER`, `DB_NAME` | MongoDB connection parts |
| `JWT_SECRET` | Long random signing secret |
| `JWT_EXPIRES_IN` | Access-token duration, e.g. `1h` |
| `FASTAPI_BASE_URL` | FastAPI base URL, normally `http://127.0.0.1:8001` |

FastAPI has its own local `ai-microservice/.env`; see `ai-microservice/app/config.py` for `MONGODB_URI`, database and Ollama settings.

Install and run the Node API:

```bash
npm ci
npm run dev
```

Useful URLs: `http://127.0.0.1:3000/health`, `http://127.0.0.1:3000/api-docs`, and API prefix `http://127.0.0.1:3000/api/v1`.

## Authorization data model

### `Users`

Stores identity/authentication only: name, normalized email, password hash, and `accountStatus` (`pending`, `active`, `disabled`). It has **no global role and no `tenantId`**.

### `Properties`

Stores each managed property: name, address, and the account that created it.

### `PropertyMemberships`

Associates one user with one property and stores their role (`owner` or `tenant`), membership status (`pending`, `active`, `revoked`), optional `tenantId`, and who granted the membership. A user can have different roles at different properties. A property can have multiple active Owners, but each property must retain at least one active Owner. A tenant record can be linked to at most one account.

All property-scoped APIs require `X-Property-Id`. The ID must be a valid property ID and the authenticated user must have an active membership for that property. Tenant API access additionally requires an active Tenant membership linked to a tenant record in that same property. Never infer Owner access from a missing role.

## First Owner setup

Public registration (`POST /api/v1/users`) creates only a pending identity. It never creates an Owner or grants access. The first Owner is created by a controlled CLI command; this is not a public API endpoint.

Set environment variables in your shell (do not commit or paste the password), then run. First-Owner bootstrapping is an operational CLI step; the app has no public API to self-assign Owner access:

```bash
OWNER_EMAIL='owner@example.com' \
OWNER_PASSWORD='use-a-long-random-password' \
PROPERTY_NAME='My Property' \
PROPERTY_ADDRESS='Optional property address' \
npm run bootstrap:owner
```

`OWNER_PASSWORD` must be at least 12 characters. The command refuses to run when an active Owner membership already exists. It creates the first Property and an active Owner membership; it does not print the password. Remove `OWNER_PASSWORD` from the shell environment after setup. If using an existing account, this controlled script resets its password, so run it deliberately.

## Existing database migration

**Back up MongoDB before migrating.** This script converts the prior global `User.role` / `User.tenantId` structure into one initial Property and property-scoped memberships. It is intended for an older, pre-membership database and refuses to run if Property or PropertyMembership records already exist.

```bash
MIGRATION_OWNER_EMAIL='existing-owner@example.com' \
MIGRATION_PROPERTY_NAME='My Property' \
MIGRATION_PROPERTY_ADDRESS='Optional address' \
npm run migrate:property-memberships
```

The selected owner email must already exist. Legacy global Owners become Owners of this initial Property; legacy user-to-tenant links are migrated only when the referenced tenant exists and is not linked to another user. Other unlinked accounts become pending. The migration adds `propertyId` to legacy tenant and maintenance-ticket records and removes the old global role/link fields. Review the log and verify the records before deploying the API and frontend together. Resolve any migration failure before retrying; do not repeatedly run a migration against partially changed data.

## User and property onboarding workflow

### Public user registration

`POST /api/v1/users` accepts `name`, `email`, and `password`. Extra fields such as `role`, `tenantId`, or `propertyId` are not accepted as permissions. The new account is `pending`, has no memberships, and cannot access tenant or owner data. A pending user can sign in to see that access has not yet been granted; the frontend must not route them to Owner by default.

### Add another Owner / co-owner

1. The person registers through `POST /api/v1/users` if they do not already have an account.
2. An existing Owner locates the account using `GET /api/v1/users?email=person@example.com` with `X-Property-Id` set to the property being managed.
3. The Owner creates the membership:

```http
POST /api/v1/properties/<propertyId>/memberships
Authorization: Bearer <owner-token>
X-Property-Id: <same-propertyId>
Content-Type: application/json
```

```json
{ "userId": "<registered-user-id>", "role": "owner" }
```

This creates an active Owner membership for that property. Other Owners remain active. An account can have an Owner membership on one property and a Tenant membership on another.

### Link a Tenant account

1. An Owner creates the tenant record via `POST /api/v1/tenants`, with the selected property's `X-Property-Id` header.
2. Register the tenant account, or locate the existing account by exact email using `GET /api/v1/users?email=tenant@example.com`.
3. Create the membership with both the account ID and tenant record ID:

```http
POST /api/v1/properties/<propertyId>/memberships
Authorization: Bearer <owner-token>
X-Property-Id: <same-propertyId>
Content-Type: application/json
```

```json
{ "userId": "<registered-user-id>", "role": "tenant", "tenantId": "<tenant-record-id>" }
```

The backend confirms the tenant record belongs to that property and is not already linked. The membership becomes active and the account is activated. If a Tenant membership is created without `tenantId`, it remains pending and cannot access that property's tenant data. Link it later via `PATCH /api/v1/properties/:propertyId/memberships/:membershipId` with `tenantId` and `status: "active"`.

### Create an additional property

Only an account that already has an active Owner membership can call `POST /api/v1/properties`. Creating the property automatically creates an active Owner membership for the creator. Each property has its own membership and tenant records.

## API reference

Swagger UI at `/api-docs` is the full OpenAPI reference. All routes below are mounted under `/api/v1`. Unless listed as a public/bootstrap route, protected property-scoped APIs require both `Authorization: Bearer <token>` and `X-Property-Id`.

### Authentication and properties

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/login` | Public | Authenticate credentials and return identity plus memberships |
| `GET` | `/auth/me` | Authenticated | Return persisted identity and memberships |
| `GET` | `/properties` | Authenticated | List the caller's active/pending property memberships |
| `POST` | `/properties` | Existing Owner | Create another property and Owner membership |
| `GET` | `/properties/:propertyId/memberships` | Owner of selected property | List memberships and safe account metadata |
| `POST` | `/properties/:propertyId/memberships` | Owner of selected property | Add a user as Owner or Tenant |
| `PATCH` | `/properties/:propertyId/memberships/:membershipId` | Owner of selected property | Change role, status or Tenant link |
| `DELETE` | `/properties/:propertyId/memberships/:membershipId` | Owner of selected property | Revoke membership (last active Owner cannot be removed) |

`GET /auth/me` and login return `data.user` with `_id`, `name`, `email`, `accountStatus`, and `memberships[]`. Each membership has `membershipId`, `propertyId`, `propertyName`, `role`, `status`, and nullable `tenantId`. **There is intentionally no global `user.role`.** If several active properties are returned, the frontend can ask the user to select one; the backend still verifies that selected membership for every scoped API call.

### User accounts

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/users` | Public | Register pending identity only |
| `GET` | `/users` | Owner of selected property | List that property's non-revoked members |
| `GET` | `/users?email=<exact-email>` | Owner of selected property | Find an existing account to invite/link |
| `GET` | `/users/:id` | Owner of selected property | Read safe account metadata for a member |
| `PATCH` | `/users/:id` | Owner of selected property | Update name/email; roles are updated on memberships instead |
| `DELETE` | `/users/:id` | Owner of selected property | Delete an account only after its memberships are revoked |

### Tenant and rental agreements

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/tenants` | Owner of selected property | List that property's tenants |
| `POST` | `/tenants` | Owner of selected property | Create a tenant record within that property |
| `PATCH` | `/tenants/:tenantId` | Owner of selected property | Update tenant name, apartment or rent |
| `DELETE` | `/tenants/:tenantId` | Owner of selected property | Delete tenant, unlink membership and attempt agreement-file cleanup |
| `POST` | `/tenants/:tenantId/agreement` | Owner of selected property | Upload/replace agreement PDF; multipart field `agreement` |
| `GET` | `/tenants/:tenantId/agreement` | Owner of selected property | Download agreement |
| `DELETE` | `/tenants/:tenantId/agreement` | Owner of selected property | Remove agreement |
| `GET` | `/tenants/me` | Active linked Tenant | Read own tenant profile |
| `GET` | `/tenants/me/agreement` | Active linked Tenant | Download own agreement |

Tenant records and apartment-number uniqueness are scoped per property. Tenant self-service derives `tenantId` from the authenticated membership, not from a request parameter. Tenant responses omit internal filesystem paths and stored filenames.

### Maintenance tickets

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/maintenance-tickets` | Active linked Tenant | Create a ticket with subject and description |
| `GET` | `/maintenance-tickets/mine` | Active linked Tenant | Get only own ticket IDs and statuses |
| `GET` | `/maintenance-tickets` | Owner of selected property | List full details for that property's tickets |
| `PATCH` | `/maintenance-tickets/:ticketId/status` | Owner of selected property | Update ticket status |

Statuses are `open`, `in_progress`, `resolved`, and `closed`. Tenant ticket identity is derived from the active membership; list and create responses intentionally do not return subject, description, internal notes or other tenant information. Ticket records store the property ID and tenant-name/apartment snapshots for history.

### Chat and activity logs

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/chat` | Authenticated | Forward a prompt to FastAPI/Ollama |
| `POST` | `/activity-logs` | Owner of selected property | Create a property-scoped activity log; user ID comes from the JWT |
| `GET` | `/activity-logs` | Owner of selected property | Query this property's activity logs |
| `GET` | `/activity-logs/:activityId` | Owner of selected property | Retrieve one log within this property |

The chat request uses `POST /api/v1/chat` with a validated `message` payload. A successful response contains `data.message` and `data.provider`. Activity logs created by the updated API include `property_id`; legacy logs without this field do not show under any property's filtered activity feed.

## Validation and errors

Zod validates request bodies, query strings and path parameters. Success responses use a `success`, `message`, `data`, and optional `meta` envelope. Errors typically use `400` for invalid input, `401` for missing/invalid authentication, `403` for absent or insufficient membership, `404` for missing scoped records, and `409` for duplicate email, membership or tenant-link conflicts.

## Checks

Run these after installing dependencies:

```bash
npm run typecheck
npm run lint
npm run test:run
# Or all three:
npm run check
```

## Security and operational notes

- Back up MongoDB before running migrations or destructive seed scripts.
- Keep `.env`, MongoDB credentials, JWT secrets, local agreement files, `node_modules`, Python virtual environments, and cache files out of source archives.
- First Owner creation is CLI-only; there is no public endpoint to grant Owner access.
- The FastAPI and Ollama ports should remain local or behind suitable access control.
- A future improvement could add invitations/email, password reset, audit reporting, and integration tests; they are not required for the property membership authorization model.
