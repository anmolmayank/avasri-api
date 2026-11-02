/** User identity and authentication state. Property roles remain in PropertyMembership. */
import { model, Schema, type HydratedDocument } from "mongoose";

export const ACCOUNT_STATUSES = ["pending", "active", "disabled"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

/** Platform roles are global application privileges, separate from property roles. */
export const PLATFORM_ROLES = ["platform_admin"] as const;
export type PlatformRole = (typeof PLATFORM_ROLES)[number] | null;

export interface User {
    name: string;
    email: string;
    password: string;
    accountStatus: AccountStatus;
    platformRole: PlatformRole;
    /** Incrementing this value revokes every previously issued access token. */
    authTokenVersion: number;
    createdAt: Date;
    updatedAt: Date;
}

export type UserDocument = HydratedDocument<User>;

const userSchema = new Schema<User>(
    {
        name: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
        email: { type: String, required: true, trim: true, lowercase: true, unique: true },
        password: { type: String, required: true, minlength: 8, select: false },
        accountStatus: { type: String, enum: ACCOUNT_STATUSES, required: true, default: "pending", index: true },
        // Public registration never accepts this field; it is assigned only by a trusted admin bootstrap process.
        platformRole: { type: String, enum: PLATFORM_ROLES, default: null, index: true },
        // Legacy records without this field are treated as version 0 by the JWT middleware.
        authTokenVersion: { type: Number, min: 0, default: 0 },
    },
    { timestamps: true, versionKey: false },
);

export default model<User>("User", userSchema);
