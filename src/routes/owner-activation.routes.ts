import express from "express";
import * as ownerActivationController from "../controllers/owner-activation.controller.js";
import validate from "../middlewares/validate.middleware.js";
import { ownerActivationRateLimiter } from "../middlewares/owner-activation-rate-limit.middleware.js";
import { ownerActivationSchema } from "../validations/owner-activation.validation.js";

const router = express.Router();

/**
 * @swagger
 * /auth/owner/activate:
 *   post:
 *     tags: [Authentication]
 *     operationId: activateInvitedOwner
 *     summary: Activate an invited Owner account
 *     description: Exchanges the one-time temporary password issued by a Platform Admin for a permanent password. The invitation is valid for 24 hours and at most five incorrect attempts. A successful activation updates the User, OwnerOnboarding and pending Owner memberships atomically, consumes the invitation and revokes prior tokens. The endpoint does not issue a JWT; the Owner must sign in through /auth/login.
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             additionalProperties: false
 *             required: [email, temporaryPassword, newPassword]
 *             properties:
 *               email:
 *                 type: string
 *                 format: email
 *               temporaryPassword:
 *                 type: string
 *                 minLength: 1
 *                 maxLength: 128
 *               newPassword:
 *                 type: string
 *                 minLength: 12
 *                 description: Permanent password; bcrypt accepts at most 72 UTF-8 bytes.
 *     responses:
 *       '200':
 *         description: Owner activated. Sign in using the new password.
 *       '400':
 *         description: Invalid, expired, consumed or locked activation credential, or validation failure.
 *       '429':
 *         description: Too many activation attempts from this client.
 *       '500':
 *         description: Unexpected server or database error.
 */
router.post(
    "/activate",
    ownerActivationRateLimiter,
    validate(ownerActivationSchema),
    ownerActivationController.activateOwner,
);

export default router;
