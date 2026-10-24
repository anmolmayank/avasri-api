import { Router } from "express";
import * as propertyController from "../controllers/property.controller.js";
import authenticate from "../middlewares/auth.middleware.js";
import authorizeOwner from "../middlewares/authorize.middleware.js";
import authorizeAnyOwner from "../middlewares/authorize-any-owner.middleware.js";
import resolvePropertyContext from "../middlewares/property-context.middleware.js";
import validate from "../middlewares/validate.middleware.js";
import {
    addPropertyMembershipSchema,
    createPropertySchema,
    membershipIdParamsSchema,
    propertyIdParamsSchema,
    updatePropertyMembershipSchema,
} from "../validations/property.validation.js";

const router = Router();

/**
 * @openapi
 * /properties:
 *   get:
 *     tags: [Properties]
 *     summary: List the authenticated user's property memberships
 *     security: [{ BearerAuth: [] }]
 *     responses:
 *       "200": { description: Active and pending memberships returned. }
 *       "401": { description: Authentication required. }
 */
router.get("/", authenticate, propertyController.listMyProperties);

/**
 * @openapi
 * /properties:
 *   post:
 *     tags: [Properties]
 *     summary: Create another property
 *     description: The caller must already have an active Owner membership somewhere. This endpoint is not used to bootstrap the first Owner.
 *     security: [{ BearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name]
 *             properties:
 *               name: { type: string, minLength: 2, maxLength: 120 }
 *               address: { type: string, maxLength: 500 }
 *     responses:
 *       "201": { description: Property created with an active Owner membership for the creator. }
 *       "403": { description: An active Owner membership is required. }
 */
router.post("/", authenticate, authorizeAnyOwner, validate(createPropertySchema), propertyController.createProperty);

/**
 * @openapi
 * /properties/{propertyId}/memberships:
 *   get:
 *     tags: [Properties]
 *     summary: List memberships for a property
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: header
 *         name: X-Property-Id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       "200": { description: Memberships and safe user metadata returned. }
 *       "403": { description: Owner membership required for selected property. }
 */
router.get("/:propertyId/memberships", authenticate, resolvePropertyContext, authorizeOwner, validate(propertyIdParamsSchema), propertyController.getMembers);

/**
 * @openapi
 * /properties/{propertyId}/memberships:
 *   post:
 *     tags: [Properties]
 *     summary: Add an Owner or Tenant membership
 *     description: The user must already have an account. Tenant memberships require a tenantId to become active; without it, the membership is pending.
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: header
 *         name: X-Property-Id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [userId, role]
 *             properties:
 *               userId: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *               role: { type: string, enum: [owner, tenant] }
 *               tenantId: { type: string, nullable: true, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       "201": { description: Membership created. }
 *       "403": { description: Owner membership required for selected property. }
 *       "409": { description: Duplicate membership or tenant link. }
 */
router.post("/:propertyId/memberships", authenticate, resolvePropertyContext, authorizeOwner, validate(addPropertyMembershipSchema), propertyController.addMember);

/**
 * @openapi
 * /properties/{propertyId}/memberships/{membershipId}:
 *   patch:
 *     tags: [Properties]
 *     summary: Update a property membership
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: path
 *         name: membershipId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: header
 *         name: X-Property-Id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               role: { type: string, enum: [owner, tenant] }
 *               status: { type: string, enum: [pending, active, revoked] }
 *               tenantId: { type: string, nullable: true }
 *     responses:
 *       "200": { description: Membership updated. }
 *       "400": { description: Invalid role/status/tenant relationship. }
 *       "409": { description: Last active Owner or duplicate tenant link protection. }
 *   delete:
 *     tags: [Properties]
 *     summary: Revoke a property membership
 *     security: [{ BearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: propertyId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: path
 *         name: membershipId
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *       - in: header
 *         name: X-Property-Id
 *         required: true
 *         schema: { type: string }
 *     responses:
 *       "200": { description: Membership revoked. }
 *       "409": { description: The last active Owner cannot be revoked. }
 */
router.patch("/:propertyId/memberships/:membershipId", authenticate, resolvePropertyContext, authorizeOwner, validate(updatePropertyMembershipSchema), propertyController.updateMember);
router.delete("/:propertyId/memberships/:membershipId", authenticate, resolvePropertyContext, authorizeOwner, validate(membershipIdParamsSchema), propertyController.revokeMember);

export default router;
