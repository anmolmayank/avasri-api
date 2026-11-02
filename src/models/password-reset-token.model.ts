/** Stores only a digest of a short-lived, one-time Admin password-reset token. */
import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface PasswordResetToken {
    userId: Types.ObjectId;
    tokenHash: string;
    expiresAt: Date;
    createdAt: Date;
}

export type PasswordResetTokenDocument = HydratedDocument<PasswordResetToken>;

const passwordResetTokenSchema = new Schema<PasswordResetToken>(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        tokenHash: { type: String, required: true, unique: true, select: false },
        expiresAt: { type: Date, required: true },
    },
    { timestamps: { createdAt: true, updatedAt: false }, versionKey: false },
);

// MongoDB removes expired records asynchronously; repository queries also check expiresAt explicitly.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default model<PasswordResetToken>("PasswordResetToken", passwordResetTokenSchema);
