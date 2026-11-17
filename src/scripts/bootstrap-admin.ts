import "dotenv/config";
import bcrypt from "bcrypt";
import mongoose from "mongoose";
import UserModel from "../models/user.model.js";
import connectDB from "../config/db.js";
import { authConfig } from "../constants/auth.js";

/**
 * Provision the first platform administrator through an operator-controlled CLI.
 * This command is intentionally not exposed as a public API or UI operation.
 */
const bootstrapAdmin = async (): Promise<void> => {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const name = process.env.ADMIN_NAME?.trim();
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !name || !password) {
        throw new Error("Set ADMIN_EMAIL, ADMIN_NAME and ADMIN_PASSWORD for this one-time command.");
    }
    if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
        throw new Error("ADMIN_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.");
    }

    await connectDB();

    const existingAdmin = await UserModel.findOne({ platformRole: "platform_admin" }).select("email").lean();
    if (existingAdmin) {
        throw new Error("A platform administrator already exists. The bootstrap command will not create another one.");
    }

    const passwordHash = await bcrypt.hash(password, authConfig.PASSWORD_SALT_ROUNDS);
    const existingAccount = await UserModel.findOne({ email }).select("_id").lean();

    if (existingAccount) {
        // Explicit CLI execution is the only initial promotion path for an existing identity.
        await UserModel.updateOne(
            { _id: existingAccount._id },
            {
                $set: {
                    name,
                    password: passwordHash,
                    accountStatus: "active",
                    platformRole: "platform_admin",
                },
                $inc: { authTokenVersion: 1 },
            },
        );
        console.info(`Existing account ${email} has been provisioned as the initial platform administrator.`);
    } else {
        await UserModel.create({
            name,
            email,
            password: passwordHash,
            accountStatus: "active",
            platformRole: "platform_admin",
            authTokenVersion: 0,
        });
        console.info(`Initial platform administrator ${email} has been created.`);
    }
};

try {
    await bootstrapAdmin();
} catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unknown bootstrap failure.";
    console.error(`Admin bootstrap failed: ${message}`);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
