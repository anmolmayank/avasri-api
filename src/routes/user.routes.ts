import express from "express";

import * as userController from "../controllers/user.controller.js";

import authenticate from "../middlewares/auth.middleware.js";
import authorizeOwner from "../middlewares/authorize.middleware.js";
import resolvePropertyContext from "../middlewares/property-context.middleware.js";
import validate from "../middlewares/validate.middleware.js";

import {
    createUserSchema,
    getUserSchema,
    updateUserSchema,
    deleteUserSchema,
    listUsersSchema,
} from "../validations/user.validation.js";

const router = express.Router();

/**
 * ------------------------------------------------------------------
 * Public Routes
 * ------------------------------------------------------------------
 */

/**
 * @openapi
 * /users:
 *   post:
 *     tags: [Users]
 *     summary: Register a user account
 *     description: Public registration creates a pending identity account only; it does not assign a global role or grant property access.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required: [name, email, password]
 *             properties:
 *               name: { type: string, minLength: 2, maxLength: 100, example: Tenant Name }
 *               email: { type: string, format: email, example: tenant@example.com }
 *               password: { type: string, minLength: 8, format: password }
 *     responses:
 *       "201": { description: Tenant account created with no tenant association yet. }
 *       "409": { description: Email already exists. }
 */
router.post(
    "/",
    validate(createUserSchema),
    userController.createUser,
);

/**
 * ------------------------------------------------------------------
 * Protected Routes
 * ------------------------------------------------------------------
 */

/**
 * @openapi
 * /users:
 *   get:
 *     tags: [Users]
 *     summary: List user accounts (owner only)
 *     description: Returns accounts linked to the selected property. Provide an exact email query to locate an account for membership onboarding.
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: header
 *         name: X-Property-Id
 *         required: true
 *         schema: { type: string }
 *       - in: query
 *         name: email
 *         required: false
 *         description: Exact email lookup used to find a registered account for membership onboarding.
 *         schema: { type: string, format: email }
 *     responses:
 *       "200": { description: User accounts returned. }
 *       "403": { description: Owner access required. }
 */
router.get("/", authenticate, resolvePropertyContext, authorizeOwner, validate(listUsersSchema), userController.getUsers);

/**
 * @openapi
 * /users/{id}:
 *   get:
 *     tags: [Users]
 *     summary: Get a user by ID (owner only)
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       "200": { description: Safe user metadata returned. }
 *       "403": { description: Owner access required. }
 *       "404": { description: User not found. }
 */
router.get(
    "/:id",
    authenticate,
    resolvePropertyContext,
    validate(getUserSchema),
    authorizeOwner,
    userController.getUserById,
);

/**
 * @openapi
 * /users/{id}:
 *   patch:
 *     tags: [Users]
 *     summary: Update user identity details (owner only)
 *     description: Updates name or email for an account that is already a member of the selected property. Role and tenant association are managed through PropertyMembership endpoints.
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             minProperties: 1
 *             properties:
 *               name: { type: string, minLength: 2, maxLength: 100 }
 *               email: { type: string, format: email }
 *     responses:
 *       "200": { description: User updated. }
 *       "400": { description: Validation failed or invalid role/tenant relationship. }
 *       "403": { description: Owner access required. }
 *       "404": { description: User or tenant not found. }
 *       "409": { description: Tenant already linked to another account. }
 */
router.patch(
    "/:id",
    authenticate,
    resolvePropertyContext,
    validate(updateUserSchema),
    authorizeOwner,
    userController.updateUser,
);

/**
 * @openapi
 * /users/{id}:
 *   delete:
 *     tags: [Users]
 *     summary: Delete a user account (owner only)
 *     security:
 *       - BearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string, pattern: '^[a-fA-F0-9]{24}$' }
 *     responses:
 *       "200": { description: User account deleted. }
 *       "403": { description: Owner access required. }
 *       "404": { description: User not found. }
 */
router.delete(
    "/:id",
    authenticate,
    resolvePropertyContext,
    validate(deleteUserSchema),
    authorizeOwner,
    userController.deleteUser,
);

export default router;