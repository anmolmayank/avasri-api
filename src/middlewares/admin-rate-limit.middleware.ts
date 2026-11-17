import type { RequestHandler } from "express";
import { httpStatus } from "../constants/httpStatus.js";
import ApiError from "../utils/ApiError.js";

interface RateLimitOptions {
    readonly windowMs: number;
    readonly maxRequests: number;
    readonly message: string;
}

interface RateLimitBucket {
    count: number;
    resetAt: number;
}

/**
 * Small per-process limiter for local and single-instance protection.
 * Use a shared Redis/API-gateway limiter before horizontally scaling production.
 *
 * The map is intentionally scoped to this middleware instance so each limiter
 * has an independent request budget.
 */
export function createAdminRateLimiter(options: RateLimitOptions): RequestHandler {
    const buckets = new Map<string, RateLimitBucket>();

    return (req, res, next): void => {
        const now = Date.now();
        const clientIp = req.ip ?? req.socket.remoteAddress ?? "unknown";

        // Opportunistically remove expired buckets so the in-memory store stays bounded.
        for (const [key, bucket] of buckets) {
            if (bucket.resetAt <= now) {
                buckets.delete(key);
            }
        }

        const bucket = buckets.get(clientIp);

        if (!bucket || bucket.resetAt <= now) {
            buckets.set(clientIp, {
                count: 1,
                resetAt: now + options.windowMs,
            });
            next();
            return;
        }

        if (bucket.count >= options.maxRequests) {
            const retryAfterSeconds = Math.max(
                1,
                Math.ceil((bucket.resetAt - now) / 1000),
            );

            res.setHeader("Retry-After", String(retryAfterSeconds));
            next(new ApiError(httpStatus.TOO_MANY_REQUESTS, options.message));
            return;
        }

        bucket.count += 1;
        next();
    };
}

/** Limit repeated Admin login attempts from the same client IP. */
export const adminLoginRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    message: "Too many sign-in attempts. Please try again later.",
});

/**
 * Limit password-change attempts. This endpoint is authenticated, but a limit
 * adds protection against repeated current-password guesses.
 */
export const adminChangePasswordRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 5,
    message: "Too many password-change attempts. Please try again later.",
});

/** @deprecated Retained temporarily for compatibility with any remaining legacy imports. */
export const adminForgotPasswordRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 5,
    message: "Too many password-reset requests. Please try again later.",
});

/** @deprecated Retained temporarily for compatibility with any remaining legacy imports. */
export const adminResetPasswordRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    message: "Too many password-reset attempts. Please request a new link later.",
});

/** Limit Owner/Property provisioning to reduce accidental or abusive bulk creation. */
export const adminOwnerProvisioningRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 15,
    message: "Too many Owner or Property provisioning attempts. Please try again later.",
});

/** Credential reissue is more sensitive and receives a smaller per-IP budget. */
export const adminOwnerCredentialRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 5,
    message: "Too many activation-credential reissue attempts. Please try again later.",
});
