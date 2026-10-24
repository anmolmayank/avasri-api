# Property Membership RBAC and Maintenance Tickets

The current model separates identity from authorization:

- `User`: name, normalized email, password hash, account status. It has no global role or tenant link.
- `Property`: managed property metadata.
- `PropertyMembership`: `userId`, `propertyId`, `role` (`owner` or `tenant`), status (`pending`, `active`, `revoked`), optional `tenantId`, and `grantedBy`.
- `Tenant`: belongs to a property through `propertyId`; apartment number is unique within a property.
- `MaintenanceTicket`: includes `propertyId`, `tenantId`, tenant/apartment snapshots, subject, description, and status.

## Authentication and access rules

`POST /api/v1/users` only creates a pending identity. It never accepts role, property, or tenant links. First Owner access is established by `npm run bootstrap:owner`, a controlled CLI command requiring `OWNER_EMAIL`, `OWNER_PASSWORD`, and `PROPERTY_NAME`.

`POST /api/v1/auth/login` and `GET /api/v1/auth/me` return the authenticated identity and its memberships. There is intentionally no global role. Property-scoped routes require `X-Property-Id`, and `resolvePropertyContext` verifies the caller has an active membership for that property. Owner routes require `role=owner`; tenant self-service requires `role=tenant` with an active linked tenant record.

## Migrating an older database

Back up MongoDB first. Run `npm run migrate:property-memberships` with `MIGRATION_OWNER_EMAIL` and `MIGRATION_PROPERTY_NAME`. The migration creates one initial Property, migrates existing global Owner/tenant links into memberships, backfills tenant and ticket property IDs, and removes legacy global fields. This script is designed only for a pre-membership database.

## Tenant onboarding

1. Public user registration creates a pending account with no access.
2. An Owner creates a tenant record inside the selected property.
3. The Owner looks up the registered identity using `GET /api/v1/users?email=<exact-email>`.
4. The Owner creates `POST /api/v1/properties/:propertyId/memberships` with `{ "userId": "...", "role": "tenant", "tenantId": "..." }`.
5. The backend verifies that the tenant record belongs to that property and has not been linked elsewhere, then activates the membership/account.

Tenant records can be linked to only one account. Membership updates must retain at least one active Owner for each property.

## Co-owner onboarding

The intended co-owner registers or uses an existing account. An Owner then creates a membership with `{ "userId": "...", "role": "owner" }`. This Owner applies only to the selected property. Multiple active Owners are supported.

## Endpoint access matrix

| Endpoint | Owner of selected property | Tenant of selected property |
|---|---:|---:|
| `GET /tenants` and tenant CRUD/agreement routes | Allowed | Denied |
| `GET /tenants/me` and `/tenants/me/agreement` | Denied | Own linked tenant only |
| `POST /maintenance-tickets` | Denied | Create ticket for linked tenant |
| `GET /maintenance-tickets/mine` | Denied | Own ticket IDs/statuses only |
| `GET /maintenance-tickets` | Full tickets for selected property | Denied |
| `PATCH /maintenance-tickets/:ticketId/status` | Allowed for selected property | Denied |
| `/properties/:propertyId/memberships` | Manage memberships for selected property | Denied |
| `/users` | Safe identity metadata for member management | Denied |

## Ticket privacy and scoping

Ticket creation derives tenant ID, name, apartment, and property from the active membership. Tenant-facing responses intentionally contain only a ticket ID and status; subject, description, and Owner-only detail remain private. Owner ticket queries and status changes are scoped to `propertyId`.

## Verification

Added/updated unit tests cover pending registration, membership-based login data, owner authorization context, property-scoped ticket reads/writes, and tenant self-service scoping. Full TypeScript, lint, and Vitest checks still need to be run in an environment with npm dependencies installed.
