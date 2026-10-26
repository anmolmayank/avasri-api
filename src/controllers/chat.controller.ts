
/**
 * Chat Controller
 *
 * Responsibilities:
 * - Handle incoming chat HTTP requests.
 * - Read the request body after validation middleware has run.
 * - Delegate chat generation to the service layer.
 * - Return a standardized API response.
 */

import type { Request, Response } from "express";

import { generateChatResponse } from "../services/chat.service.js";
import { ok } from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";

import type {
    ChatRequestInput,
} from "../validations/chat.validation.js";

/**
 * POST /api/v1/chat
 *
 * Generates a response using the locally configured AI model.
 */
export const chat = catchAsync(
    async (req: Request, res: Response) => {
        // Validation middleware populates req.validated.body.
        const payload = req.validated?.body as ChatRequestInput;

        // Forward the validated request to the chat service.
        // The active role is resolved server-side from the JWT and X-Property-Id.
        // Never accept role information from the browser request body.
        const propertyContext = req.propertyContext;
        if (!propertyContext) {
            throw new Error("Chat request is missing its resolved property context.");
        }
        const result = await generateChatResponse({
            message: payload.message,
            role: propertyContext.role,
        });

        // Keep the API response consistent with other Node.js endpoints.
        return ok(
            res,
            result,
            "Chat response generated successfully",
        );
    },
);
