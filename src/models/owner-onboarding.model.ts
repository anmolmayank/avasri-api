/**
 * Persistent platform-level lifecycle record for a user who has been onboarded
 * as an Owner. This is an administrative registry, not an authorization role.
 *
 * Property access is still determined exclusively by PropertyMembership.
 */
import { model, Schema, Types, type HydratedDocument } from "mongoose";

export const OWNER_ONBOARDING_STATUSES = [
    "pending_activation",
    "active",
    "suspended",
    "revoked",
] as const;

export type OwnerOnboardingStatus =
    (typeof OWNER_ONBOARDING_STATUSES)[number];

export interface OwnerOnboarding {
    /** The single User account being onboarded as an Owner. */
    userId: Types.ObjectId;

    /** Platform Admin who initiated this Owner onboarding record. */
    createdBy: Types.ObjectId;

    /** Current platform-level onboarding lifecycle state. */
    status: OwnerOnboardingStatus;

    /** Owner memberships created/managed as part of this onboarding. */
    membershipIds: Types.ObjectId[];

    /** Set after the invited user completes activation. */
    activatedAt: Date | null;

    createdAt: Date;
    updatedAt: Date;
}

export type OwnerOnboardingDocument = HydratedDocument<OwnerOnboarding>;

const ownerOnboardingSchema = new Schema<OwnerOnboarding>(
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
            index: true,
        },
        status: {
            type: String,
            enum: OWNER_ONBOARDING_STATUSES,
            required: true,
            default: "pending_activation",
            index: true,
        },
        membershipIds: {
            type: [{ type: Schema.Types.ObjectId, ref: "PropertyMembership" }],
            default: [],
        },
        activatedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: true, versionKey: false },
);

// One platform onboarding record per User; additional properties add memberships
// to this record rather than creating duplicate Owner onboarding records.
ownerOnboardingSchema.index({ userId: 1 }, { unique: true });

export default model<OwnerOnboarding>(
    "OwnerOnboarding",
    ownerOnboardingSchema,
);
