/**
 * One-time bootstrap for an installation that has no active Owner.
 * Required environment variables: OWNER_EMAIL, OWNER_PASSWORD, PROPERTY_NAME.
 * Optional: PROPERTY_ADDRESS.
 * Refuses to run if any active Owner membership already exists.
 */
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import connectDB from "../config/db.js";
import { authConfig } from "../constants/auth.js";
import PropertyModel from "../models/property.model.js";
import PropertyMembershipModel from "../models/property-membership.model.js";
import UserModel from "../models/user.model.js";

const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
const plainPassword = process.env.OWNER_PASSWORD;
const propertyName = process.env.PROPERTY_NAME?.trim();
const propertyAddress = process.env.PROPERTY_ADDRESS?.trim() ?? "";

if (!email || !plainPassword || !propertyName) {
    throw new Error("Set OWNER_EMAIL, OWNER_PASSWORD, and PROPERTY_NAME before running npm run bootstrap:owner.");
}
if (plainPassword.length < 12) {
    throw new Error("OWNER_PASSWORD must contain at least 12 characters for first-Owner bootstrap.");
}

await connectDB();
try {
    const existingOwner = await PropertyMembershipModel.exists({ role: "owner", status: "active" });
    if (existingOwner) {
        throw new Error("An active Owner already exists. Bootstrap is disabled after initial setup.");
    }

    const existingUser = await UserModel.findOne({ email }).select("_id accountStatus").lean();
    let userId: mongoose.Types.ObjectId;
    const password = await bcrypt.hash(plainPassword, authConfig.PASSWORD_SALT_ROUNDS);
    const localPart = email.split("@")[0].replace(/[._-]+/g, " ").trim();
    const displayName = localPart.length >= 2 ? localPart : "Property Owner";
    if (existingUser) {
        // This is a controlled local/server CLI operation, not a public endpoint.
        await UserModel.collection.updateOne(
            { _id: existingUser._id },
            { $set: { password, accountStatus: "active", email }, $unset: { role: "", tenantId: "" } },
        );
        userId = existingUser._id;
    } else {
        const created = await UserModel.create({
            name: displayName,
            email,
            password,
            accountStatus: "active",
        });
        userId = created._id;
    }

    const property = await PropertyModel.create({ name: propertyName, address: propertyAddress, createdBy: userId });
    try {
        await PropertyMembershipModel.create({
            userId,
            propertyId: property._id,
            role: "owner",
            status: "active",
            tenantId: null,
            grantedBy: userId,
        });
    } catch (error) {
        await PropertyModel.deleteOne({ _id: property._id });
        throw error;
    }

    console.log("First Owner created successfully.");
    console.log(`Owner email: ${email}`);
    console.log(`Property: ${propertyName}`);
    console.log(`Property ID: ${property._id.toString()}`);
    console.log("The password was not printed. Remove OWNER_PASSWORD from your shell environment.");
} finally {
    await mongoose.disconnect();
}
