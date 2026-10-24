/**
 * Migrates the previous global User.role/User.tenantId model to Property and
 * PropertyMembership. Back up MongoDB before running this script.
 *
 * Required: MIGRATION_OWNER_EMAIL and MIGRATION_PROPERTY_NAME.
 * Optional: MIGRATION_PROPERTY_ADDRESS.
 *
 * The specified email is the explicitly trusted first Owner. Existing records
 * with role=owner are also mapped as Owners of this initial property. Other
 * unlinked accounts receive no membership and remain pending.
 */
import mongoose from "mongoose";
import { Types } from "mongoose";
import connectDB from "../config/db.js";
import UserModel from "../models/user.model.js";
import PropertyModel from "../models/property.model.js";
import PropertyMembershipModel from "../models/property-membership.model.js";
import TenantModel from "../models/tenant.model.js";
import MaintenanceTicketModel from "../models/maintenance-ticket.model.js";

mongoose.set("autoIndex", false);
const ownerEmail = process.env.MIGRATION_OWNER_EMAIL?.trim().toLowerCase();
const propertyName = process.env.MIGRATION_PROPERTY_NAME?.trim();
const propertyAddress = process.env.MIGRATION_PROPERTY_ADDRESS?.trim() ?? "";
if (!ownerEmail || !propertyName) {
    throw new Error("Set MIGRATION_OWNER_EMAIL and MIGRATION_PROPERTY_NAME before npm run migrate:property-memberships.");
}

await connectDB();
try {
    const users = UserModel.collection;
    const userDocs = await users.find({}).toArray();
    const owner = userDocs.find((user) => String(user.email).toLowerCase() === ownerEmail);
    if (!owner) throw new Error(`No account exists for MIGRATION_OWNER_EMAIL '${ownerEmail}'. No migration was applied.`);

    const membershipCount = await PropertyMembershipModel.collection.countDocuments();
    const propertyCount = await PropertyModel.collection.countDocuments();
    if (membershipCount > 0 || propertyCount > 0) {
        throw new Error("Property or membership records already exist. This migration is intended for the pre-membership schema and will not run over existing data.");
    }

    // Remove the legacy global apartment-number index before applying the new
    // per-property unique index. Ignore the error if the old index is absent.
    try { await TenantModel.collection.dropIndex("apartmentNumber_1"); }
    catch (error) {
        const code = (error as { code?: number }).code;
        if (code !== 27 && code !== 26) throw error;
    }

    const now = new Date();
    const propertyId = new Types.ObjectId();
    await PropertyModel.collection.insertOne({
        _id: propertyId,
        name: propertyName,
        address: propertyAddress,
        createdBy: owner._id,
        createdAt: now,
        updatedAt: now,
    });
    await TenantModel.collection.updateMany(
        { propertyId: { $exists: false } },
        { $set: { propertyId } },
    );
    await MaintenanceTicketModel.collection.updateMany(
        { propertyId: { $exists: false } },
        { $set: { propertyId } },
    );

    const seenTenantIds = new Set<string>();
    const membershipDocs: Record<string, unknown>[] = [];
    for (const legacyUser of userDocs) {
        const isExplicitOwner = String(legacyUser._id) === String(owner._id);
        const legacyRole = legacyUser.role;
        let role: "owner" | "tenant" | null = null;
        let tenantId: Types.ObjectId | null = null;
        let status: "active" | "pending" = "pending";

        if (isExplicitOwner || legacyRole === "owner") {
            role = "owner";
            status = "active";
        } else if (legacyUser.tenantId && (legacyRole === "tenant" || !legacyRole)) {
            const rawTenantId = String(legacyUser.tenantId);
            const validTenantId = Types.ObjectId.isValid(rawTenantId);
            const tenantExists = validTenantId
                ? await TenantModel.collection.findOne({ _id: new Types.ObjectId(rawTenantId), propertyId })
                : null;
            if (tenantExists && !seenTenantIds.has(rawTenantId)) {
                role = "tenant";
                status = "active";
                tenantId = new Types.ObjectId(rawTenantId);
                seenTenantIds.add(rawTenantId);
            } else if (tenantExists) {
                console.warn(`Skipped duplicate account-to-tenant link for tenant ${rawTenantId}; resolve it manually after migration.`);
            }
        }

        if (role) {
            membershipDocs.push({
                _id: new Types.ObjectId(),
                userId: legacyUser._id,
                propertyId,
                role,
                status,
                tenantId,
                grantedBy: owner._id,
                createdAt: now,
                updatedAt: now,
            });
        }

        await users.updateOne(
            { _id: legacyUser._id },
            {
                $set: { accountStatus: role ? "active" : "pending" },
                $unset: { role: "", tenantId: "" },
            },
        );
    }

    if (!membershipDocs.some((member) => String(member.userId) === String(owner._id) && member.role === "owner")) {
        membershipDocs.push({
            _id: new Types.ObjectId(), userId: owner._id, propertyId,
            role: "owner", status: "active", tenantId: null, grantedBy: owner._id,
            createdAt: now, updatedAt: now,
        });
        await users.updateOne({ _id: owner._id }, { $set: { accountStatus: "active" } });
    }

    if (membershipDocs.length) await PropertyMembershipModel.collection.insertMany(membershipDocs);
    await TenantModel.collection.createIndex({ propertyId: 1, apartmentNumber: 1 }, { unique: true });
    await PropertyMembershipModel.collection.createIndex({ userId: 1, propertyId: 1 }, { unique: true });
    await PropertyMembershipModel.collection.createIndex(
        { tenantId: 1 },
        { unique: true, partialFilterExpression: { tenantId: { $type: "objectId" } } },
    );

    console.log("Property membership migration completed.");
    console.log(`Property: ${propertyName}`);
    console.log(`Property ID: ${propertyId.toString()}`);
    console.log(`Memberships created: ${membershipDocs.length}`);
    console.log("Legacy User.role and User.tenantId fields were removed. Review the generated property/membership list before deploying the updated frontend.");
} finally {
    await mongoose.disconnect();
}
