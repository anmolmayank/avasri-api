import type { AccountStatus } from "../models/user.model.js";

export interface User {
    _id: string;
    name: string;
    email: string;
    accountStatus: AccountStatus;
    createdAt: Date;
    updatedAt: Date;
}
