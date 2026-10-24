/** User identity and authentication state. Property-level roles live in PropertyMembership. */
import { model, Schema, type HydratedDocument } from "mongoose";

export const ACCOUNT_STATUSES = ["pending", "active", "disabled"] as const;
export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export interface User {
    name: string;
    email: string;
    password: string;
    accountStatus: AccountStatus;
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
    },
    { timestamps: true, versionKey: false },
);

export default model<User>("User", userSchema);
