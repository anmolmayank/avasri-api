import { Router } from "express";
import * as adminOwnerController from "../controllers/admin-owner.controller.js";
import authenticate from "../middlewares/auth.middleware.js";
import requirePlatformAdmin from "../middlewares/require-platform-admin.middleware.js";
import validate from "../middlewares/validate.middleware.js";
import {
    adminOwnerCredentialRateLimiter,
    adminOwnerProvisioningRateLimiter,
} from "../middlewares/admin-rate-limit.middleware.js";
import {
    assignOwnerToPropertySchema,
    createAdminOwnerSchema,
    createOwnerWithPropertySchema,
    createPropertyForOwnerSchema,
    listAdminOwnersSchema,
    listAdminPropertiesSchema,
    ownerIdParamsSchema,
    propertyIdParamsSchema,
} from "../validations/admin-owner.validation.js";

const router = Router();

// Every route in this router is global platform administration, not property-level Owner access.
router.use(authenticate, requirePlatformAdmin);

/**
 * @openapi
 * /admin/owners:
 *   post:
 *     tags: [Platform Administration]
 *     operationId: adminCreateOwner
 *     summary: Create an Owner account without a property
 *     description: Creates a pending User, OwnerOnboarding record and one-time activation invitation in one MongoDB transaction. The API generates a temporary password and returns it only in this no-store response. No platform_admin role or property membership is granted by this operation.
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [name, email]
 *             properties:
 *               name: { type: string, minLength: 2, maxLength: 100, example: Rahul Sharma }
 *               email: { type: string, format: email, example: rahul@example.com }
 *     responses:
 *       '201':
 *         description: Pending Owner created. The temporary password is returned once and must be shared securely.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     owner:
 *                       type: object
 *                       properties:
 *                         id: { type: string }
 *                         name: { type: string }
 *                         email: { type: string, format: email }
 *                         accountStatus: { type: string, example: pending }
 *                         platformRole: { type: string, nullable: true, example: null }
 *                     onboarding:
 *                       type: object
 *                       properties:
 *                         status: { type: string, example: pending_activation }
 *                         membershipIds: { type: array, items: { type: string } }
 *                     activation:
 *                       type: object
 *                       properties:
 *                         required: { type: boolean, example: true }
 *                         temporaryPassword: { type: string, description: One-time value. It is not stored in plaintext. }
 *                         expiresAt: { type: string, format: date-time }
 *       '400': { description: Request validation failed. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '409': { description: An account already exists with this email. }
 *       '429': { description: Admin provisioning rate limit exceeded. }
 *       '500': { description: Unexpected server or transaction error. }
 *   get:
 *     tags: [Platform Administration]
 *     operationId: adminListOwners
 *     summary: List onboarded Owners
 *     description: Returns Owner onboarding records and legacy accounts that already have Owner property memberships. Passwords and activation credentials are never returned.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string, maxLength: 100 }
 *     responses:
 *       '200': { description: Paginated Owner directory. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 */
router.post(
    "/owners",
    adminOwnerProvisioningRateLimiter,
    validate(createAdminOwnerSchema),
    adminOwnerController.createOwner,
);
router.get(
    "/owners",
    validate(listAdminOwnersSchema),
    adminOwnerController.listOwners,
);

/**
 * @openapi
 * /admin/onboarding/owner-with-property:
 *   post:
 *     tags: [Platform Administration]
 *     operationId: adminCreateOwnerWithFirstProperty
 *     summary: Onboard an Owner with their first property
 *     description: Atomically creates a pending User, Property, pending Owner PropertyMembership, OwnerOnboarding record and activation invitation. The generated temporary password is returned once in a no-store response.
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [owner, property]
 *             properties:
 *               owner:
 *                 type: object
 *                 additionalProperties: false
 *                 required: [name, email]
 *                 properties:
 *                   name: { type: string, minLength: 2, maxLength: 100 }
 *                   email: { type: string, format: email }
 *               property:
 *                 type: object
 *                 additionalProperties: false
 *                 required: [name]
 *                 properties:
 *                   name: { type: string, minLength: 2, maxLength: 120 }
 *                   address: { type: string, maxLength: 500 }
 *     responses:
 *       '201':
 *         description: Owner, property and pending membership created atomically. Temporary password is returned once.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     owner: { type: object, properties: { id: { type: string }, name: { type: string }, email: { type: string, format: email }, accountStatus: { type: string, example: pending }, platformRole: { type: string, nullable: true, example: null } } }
 *                     property: { type: object, properties: { id: { type: string }, name: { type: string }, address: { type: string } } }
 *                     membership: { type: object, properties: { id: { type: string }, role: { type: string, example: owner }, status: { type: string, example: pending } } }
 *                     activation: { type: object, properties: { required: { type: boolean, example: true }, temporaryPassword: { type: string, description: One-time value. }, expiresAt: { type: string, format: date-time } } }
 *       '400': { description: Request validation failed. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '409': { description: Email or membership conflict. }
 *       '429': { description: Admin provisioning rate limit exceeded. }
 *       '500': { description: Transaction failed; no partial records are committed. }
 */
router.post(
    "/onboarding/owner-with-property",
    adminOwnerProvisioningRateLimiter,
    validate(createOwnerWithPropertySchema),
    adminOwnerController.createOwnerWithProperty,
);

/**
 * @openapi
 * /admin/owners/{ownerId}:
 *   get:
 *     tags: [Platform Administration]
 *     operationId: adminGetOwner
 *     summary: Get an Owner and assigned properties
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: ownerId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       '200': { description: Owner details and property memberships. }
 *       '400': { description: Invalid Owner ID. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '404': { description: Owner not found. }
 */
router.get(
    "/owners/:ownerId",
    validate(ownerIdParamsSchema),
    adminOwnerController.getOwnerDetails,
);

/**
 * @openapi
 * /admin/owners/{ownerId}/activation-credential:
 *   post:
 *     tags: [Platform Administration]
 *     operationId: adminReissueOwnerActivationCredential
 *     summary: Reissue an Owner's temporary activation password
 *     description: Available only while the Owner account is pending activation. Replaces the old temporary password hash, refreshes expiry and resets failed attempts. The new temporary password is returned once in a no-store response.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: ownerId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       '200':
 *         description: New one-time temporary credential returned. The previous credential is invalidated.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success: { type: boolean, example: true }
 *                 message: { type: string }
 *                 data:
 *                   type: object
 *                   properties:
 *                     owner: { type: object, properties: { id: { type: string }, name: { type: string }, email: { type: string, format: email }, accountStatus: { type: string, example: pending } } }
 *                     activation: { type: object, properties: { required: { type: boolean, example: true }, temporaryPassword: { type: string, description: One-time value. }, expiresAt: { type: string, format: date-time } } }
 *       '400': { description: Invalid Owner ID. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '404': { description: Owner not found. }
 *       '409': { description: Owner is already active or has no pending onboarding. }
 *       '429': { description: Credential reissue rate limit exceeded. }
 */
router.post(
    "/owners/:ownerId/activation-credential",
    adminOwnerCredentialRateLimiter,
    validate(ownerIdParamsSchema),
    adminOwnerController.reissueOwnerActivationCredential,
);

/**
 * @openapi
 * /admin/properties:
 *   get:
 *     tags: [Platform Administration]
 *     operationId: adminListProperties
 *     summary: List all platform properties
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer, minimum: 1, default: 1 }
 *       - in: query
 *         name: limit
 *         schema: { type: integer, minimum: 1, maximum: 100, default: 20 }
 *       - in: query
 *         name: search
 *         schema: { type: string, maxLength: 100 }
 *     responses:
 *       '200': { description: Paginated properties with Owner membership summaries. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *   post:
 *     tags: [Platform Administration]
 *     operationId: adminCreatePropertyForOwner
 *     summary: Create a property and assign an existing Owner or active account
 *     description: Creates the property and Owner membership atomically. Active regular accounts receive an active Owner membership; pending accounts are accepted only when they already have a valid Owner activation invitation. Platform Admin accounts and disabled accounts are rejected.
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [name, ownerId]
 *             properties:
 *               name: { type: string, minLength: 2, maxLength: 120 }
 *               address: { type: string, maxLength: 500 }
 *               ownerId: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       '201': { description: Property and Owner membership created. }
 *       '400': { description: Validation failed. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '404': { description: Owner account not found. }
 *       '409': { description: Account state or membership conflict. }
 */
router.get(
    "/properties",
    validate(listAdminPropertiesSchema),
    adminOwnerController.listProperties,
);
router.post(
    "/properties",
    adminOwnerProvisioningRateLimiter,
    validate(createPropertyForOwnerSchema),
    adminOwnerController.createPropertyForOwner,
);

/**
 * @openapi
 * /admin/properties/{propertyId}:
 *   get:
 *     tags: [Platform Administration]
 *     operationId: adminGetProperty
 *     summary: Get a property and its Owner memberships
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       '200': { description: Property details and Owner accounts. }
 *       '400': { description: Invalid Property ID. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '404': { description: Property not found. }
 */
router.get(
    "/properties/:propertyId",
    validate(propertyIdParamsSchema),
    adminOwnerController.getPropertyDetails,
);

/**
 * @openapi
 * /admin/properties/{propertyId}/owners:
 *   post:
 *     tags: [Platform Administration]
 *     operationId: adminAssignOwnerToProperty
 *     summary: Assign an existing account as an Owner of a property
 *     description: Creates a property-scoped Owner membership without creating a duplicate User. Active accounts receive active membership. Pending accounts must already have a pending Owner onboarding record and unexpired activation invitation. Existing Tenant memberships are never silently converted.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [ownerId]
 *             properties:
 *               ownerId: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       '201': { description: Owner membership created. }
 *       '400': { description: Validation failed. }
 *       '401': { description: Authentication required. }
 *       '403': { description: Active Platform Admin access required. }
 *       '404': { description: Owner or Property not found. }
 *       '409': { description: Existing membership or account-state conflict. }
 */
router.post(
    "/properties/:propertyId/owners",
    adminOwnerProvisioningRateLimiter,
    validate(assignOwnerToPropertySchema),
    adminOwnerController.assignOwnerToProperty,
);

export default router;
