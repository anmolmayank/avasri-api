/**
 * Short-lived credential record used only while an invited Owner activates
 * their account. The temporary password hash lives in the existing User.password
 * field (which is excluded from ordinary User queries); this record controls
 * expiry, failed attempts and one-time consumption.
 */
import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface OwnerActivationInvitation {
    userId: Types.ObjectId;
    createdBy: Types.ObjectId;
    /** Platform Admin who most recently issued or reissued this credential. */
    lastIssuedBy: Types.ObjectId;

    /** Activation is rejected after this timestamp, regardless of TTL cleanup timing. */
    expiresAt: Date;

    /** Incremented atomically by the activation service after failed verification. */
    failedAttempts: number;

    /** Non-null after successful activation or explicit invalidation. */
    consumedAt: Date | null;

    createdAt: Date;
    updatedAt: Date;
}

export type OwnerActivationInvitationDocument =
    HydratedDocument<OwnerActivationInvitation>;

const ownerActivationInvitationSchema = new Schema<OwnerActivationInvitation>(
    {
        userId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        createdBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        lastIssuedBy: {
            type: Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        expiresAt: {
            type: Date,
            required: true,
        },
        failedAttempts: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
        },
        consumedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true, versionKey: false },
);

// Keep at most one unconsumed invitation per User. Reissue should update the
// existing unconsumed record (new User password hash, expiry and zero attempts),
// not insert a second credential that could remain valid alongside the new one.
ownerActivationInvitationSchema.index(
    { userId: 1 },
    {
        unique: true,
        partialFilterExpression: { consumedAt: null },
    },
);

// MongoDB removes expired invitation documents asynchronously. The activation
// service must still compare expiresAt with the current time before accepting it.
ownerActivationInvitationSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0 },
);

export default model<OwnerActivationInvitation>(
    "OwnerActivationInvitation",
    ownerActivationInvitationSchema,
);
