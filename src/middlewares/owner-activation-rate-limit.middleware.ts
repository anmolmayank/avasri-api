import { createAdminRateLimiter } from "./admin-rate-limit.middleware.js";

/**
 * Public activation is rate-limited by client IP. The invitation also has a
 * persistent five-failure limit. The shared limiter is process-local; use Redis
 * or an API gateway before running multiple production API instances.
 */
export const ownerActivationRateLimiter = createAdminRateLimiter({
    windowMs: 15 * 60 * 1000,
    maxRequests: 10,
    message: "Too many activation attempts. Please try again later or contact your administrator.",
});
