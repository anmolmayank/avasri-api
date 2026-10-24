/** PropertyMembership is the single source of authorization for a property. */
import { model, Schema, Types, type HydratedDocument } from "mongoose";

export const PROPERTY_ROLES = ["owner", "tenant"] as const;
export type PropertyRole = (typeof PROPERTY_ROLES)[number];
export const MEMBERSHIP_STATUSES = ["pending", "active", "revoked"] as const;
export type MembershipStatus = (typeof MEMBERSHIP_STATUSES)[number];

export interface PropertyMembership {
    userId: Types.ObjectId;
    propertyId: Types.ObjectId;
    role: PropertyRole;
    status: MembershipStatus;
    tenantId: Types.ObjectId | null;
    grantedBy: Types.ObjectId | null;
    createdAt: Date;
    updatedAt: Date;
}
export type PropertyMembershipDocument = HydratedDocument<PropertyMembership>;

const membershipSchema = new Schema<PropertyMembership>(
    {
        userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
        propertyId: { type: Schema.Types.ObjectId, ref: "Property", required: true, index: true },
        role: { type: String, enum: PROPERTY_ROLES, required: true },
        status: { type: String, enum: MEMBERSHIP_STATUSES, required: true, default: "active", index: true },
        tenantId: { type: Schema.Types.ObjectId, ref: "Tenant", default: null },
        grantedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    },
    { timestamps: true, versionKey: false },
);

membershipSchema.index({ userId: 1, propertyId: 1 }, { unique: true });
membershipSchema.index(
    { tenantId: 1 },
    { unique: true, partialFilterExpression: { tenantId: { $type: "objectId" } } },
);

membershipSchema.pre("validate", function () {
    if (this.role === "tenant" && this.status === "active" && !this.tenantId) {
        this.invalidate("tenantId", "An active tenant membership must link to a tenant record.");
    }
    if (this.role !== "tenant" && this.tenantId) {
        this.invalidate("tenantId", "Only tenant memberships can link to a tenant record.");
    }
});

export default model<PropertyMembership>("PropertyMembership", membershipSchema);
