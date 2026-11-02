import express from "express";
import * as authController from "../controllers/auth.controller.js";
import validate from "../middlewares/validate.middleware.js";
import authenticate from "../middlewares/auth.middleware.js";
import requirePlatformAdmin from "../middlewares/require-platform-admin.middleware.js";
import {
    adminChangePasswordRateLimiter,
    adminLoginRateLimiter,
} from "../middlewares/admin-rate-limit.middleware.js";
import { loginSchema } from "../validations/auth.validation.js";
import {
    adminChangePasswordSchema,
    adminLoginSchema,
} from "../validations/admin-auth.validation.js";

const router = express.Router();

/**
 * @swagger
 * /auth/login:
 *   post:
 *     tags: [Authentication]
 *     operationId: loginUser
 *     summary: Sign in an Owner or Tenant
 *     description: Authenticates an existing Owner or Tenant account for the React web application. This is the existing user login flow; it does not grant Platform Admin access.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/LoginRequest'
 *     responses:
 *       '200':
 *         description: Login successful. Returns the JWT and the user's identity with property memberships.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/LoginResponse'
 *       '400':
 *         description: Request validation failed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '401':
 *         description: Email or password is invalid.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '403':
 *         description: The account is disabled.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '500':
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post("/login", validate(loginSchema), authController.login);

/**
 * @swagger
 * /auth/me:
 *   get:
 *     tags: [Authentication]
 *     operationId: getCurrentUser
 *     summary: Get the signed-in user's identity
 *     description: Returns the authenticated user's identity and property memberships. Used by the Owner/Tenant application to restore the current session.
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       '200':
 *         description: Current user identity returned.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/CurrentUserResponse'
 *       '401':
 *         description: Missing, invalid, or expired access token, or the user no longer exists.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '500':
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get("/me", authenticate, authController.getCurrentUser);

/**
 * @swagger
 * /auth/admin/login:
 *   post:
 *     tags: [Authentication]
 *     operationId: loginPlatformAdmin
 *     summary: Sign in a Platform Admin
 *     description: Authenticates only an active account whose global platformRole is platform_admin. Owner and Tenant property membership roles do not grant access to the Admin application. Admin account provisioning is controlled separately; this endpoint does not register users.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AdminLoginRequest'
 *     responses:
 *       '200':
 *         description: Platform Admin login successful.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AdminLoginResponse'
 *       '400':
 *         description: Request validation failed.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '401':
 *         description: Credentials are invalid, the account is not active, or Platform Admin access is not assigned.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '429':
 *         description: Too many Admin login attempts. Retry after the rate-limit window.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '500':
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post(
    "/admin/login",
    adminLoginRateLimiter,
    validate(adminLoginSchema),
    authController.loginAdmin,
);

/**
 * @swagger
 * /auth/admin/me:
 *   get:
 *     tags: [Authentication]
 *     operationId: getCurrentPlatformAdmin
 *     summary: Get the signed-in Platform Admin identity
 *     description: Revalidates the persisted global Platform Admin role and returns the current Admin identity for Admin dashboard session restoration.
 *     security:
 *       - BearerAuth: []
 *     responses:
 *       '200':
 *         description: Active Platform Admin identity returned.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AdminIdentityResponse'
 *       '401':
 *         description: Missing, invalid, or expired access token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '403':
 *         description: Authenticated account is not an active Platform Admin.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '500':
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.get(
    "/admin/me",
    authenticate,
    requirePlatformAdmin,
    authController.getCurrentAdmin,
);

/**
 * @swagger
 * /auth/admin/password/change:
 *   post:
 *     tags: [Authentication]
 *     operationId: changeOwnPlatformAdminPassword
 *     summary: Change the signed-in Platform Admin's own password
 *     description: Changes only the password of the Platform Admin represented by the verified Bearer token. The request intentionally has no user ID or email field, so a caller cannot target another account. A successful change revokes all sessions (including the current one); the Admin must sign in again. No email is sent.
 *     security:
 *       - BearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/AdminChangePasswordRequest'
 *     responses:
 *       '200':
 *         description: Password changed and existing sessions revoked. Sign in again with the new password.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/AdminPasswordChangeResponse'
 *       '400':
 *         description: Validation failed, the current password is incorrect, or the new password matches the current password.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '401':
 *         description: Missing, invalid, or expired access token.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '403':
 *         description: Authenticated account is not an active Platform Admin.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '404':
 *         description: Platform Admin account was not found.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '429':
 *         description: Too many password-change attempts. Retry after the rate-limit window.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 *       '500':
 *         description: Unexpected server error.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/ErrorResponse'
 */
router.post(
    "/admin/password/change",
    authenticate,
    requirePlatformAdmin,
    adminChangePasswordRateLimiter,
    validate(adminChangePasswordSchema),
    authController.changeOwnAdminPassword,
);

export default router;
