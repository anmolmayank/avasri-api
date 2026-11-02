import { env } from "../config/env.js";

interface AdminPasswordResetEmailInput {
    readonly email: string;
    readonly name: string;
    readonly resetUrl: string;
}

const escapeHtml = (value: string): string => value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

/**
 * Send the reset link using Resend. During local development only, a missing
 * provider configuration writes the link to the API terminal for testing.
 * Production never logs reset URLs or tokens.
 */
export async function sendAdminPasswordResetEmail(
    input: AdminPasswordResetEmailInput,
): Promise<void> {
    if (!env.resendApiKey || !env.emailFrom) {
        if (env.nodeEnv !== "production") {
            console.info(`[DEV ONLY] Admin password reset link for ${input.email}: ${input.resetUrl}`);
            return;
        }

        throw new Error("Admin password-reset email provider is not configured.");
    }

    const safeName = escapeHtml(input.name);
    const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
            Authorization: `Bearer ${env.resendApiKey}`,
            "Content-Type": "application/json",
        },
        body: JSON.stringify({
            from: env.emailFrom,
            to: [input.email],
            subject: "Reset your Avasri Admin password",
            text: `Hello ${input.name},\n\nUse this one-time link to reset your Avasri Admin password. It expires in 15 minutes.\n\n${input.resetUrl}\n\nIf you did not request this, ignore this email.`,
            html: `<p>Hello ${safeName},</p><p>Use the link below to reset your Avasri Admin password. It expires in 15 minutes and can be used once.</p><p><a href="${input.resetUrl}">Reset Admin password</a></p><p>If you did not request this, you can safely ignore this email.</p>`,
        }),
        signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
        // Do not include provider response bodies; they may contain personal data.
        throw new Error(`Password-reset email provider returned HTTP ${response.status}.`);
    }
}
