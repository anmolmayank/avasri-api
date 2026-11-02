import PasswordResetTokenModel from "../models/password-reset-token.model.js";

export const deleteForUser = (userId: string) =>
    PasswordResetTokenModel.deleteMany({ userId });

/** Remove only the specific token whose email delivery failed. */
export const deleteByTokenHash = (tokenHash: string) =>
    PasswordResetTokenModel.deleteOne({ tokenHash });

export const create = (input: {
    readonly userId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
}) => PasswordResetTokenModel.create(input);

/** Atomic find-and-delete makes a valid reset token single-use under concurrent requests. */
export const consumeIfValid = (tokenHash: string) =>
    PasswordResetTokenModel.findOneAndDelete({
        tokenHash,
        expiresAt: { $gt: new Date() },
    }).select("+tokenHash").lean();
