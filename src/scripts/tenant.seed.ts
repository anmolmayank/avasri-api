/**
 * Seeds development tenant records for one explicitly selected property.
 *
 * Usage: PROPERTY_ID=<24-char ObjectId> npm run seed:tenants
 * This script only inserts into the selected property and refuses to run if
 * tenant records already exist; it never deletes existing property data.
 */
import mongoose, { Types } from "mongoose";
import connectDB from "../config/db.js";
import TenantModel from "../models/tenant.model.js";

const propertyId = process.env.PROPERTY_ID?.trim();
if (!propertyId || !Types.ObjectId.isValid(propertyId)) {
    throw new Error("Set PROPERTY_ID to an existing property's MongoDB ObjectId before running npm run seed:tenants.");
}

const tenants = [
    { tenantName: "Rahul Sharma", apartmentNumber: "A-101", monthlyRent: 25000 },
    { tenantName: "Priya Singh", apartmentNumber: "A-102", monthlyRent: 27000 },
    { tenantName: "Aman Verma", apartmentNumber: "A-103", monthlyRent: 26000 },
    { tenantName: "Sneha Patel", apartmentNumber: "B-201", monthlyRent: 32000 },
    { tenantName: "Arjun Nair", apartmentNumber: "B-202", monthlyRent: 31000 },
    { tenantName: "Neha Gupta", apartmentNumber: "B-203", monthlyRent: 29000 },
    { tenantName: "Rohit Das", apartmentNumber: "C-301", monthlyRent: 35000 },
    { tenantName: "Pooja Mishra", apartmentNumber: "C-302", monthlyRent: 34000 },
    { tenantName: "Vikram Rao", apartmentNumber: "C-303", monthlyRent: 33000 },
    { tenantName: "Anjali Mehta", apartmentNumber: "D-401", monthlyRent: 40000 },
];

try {
    await connectDB();
    const propertyObjectId = new Types.ObjectId(propertyId);
    const existingTenants = await TenantModel.countDocuments({ propertyId: propertyObjectId });
    if (existingTenants > 0) {
        throw new Error(`Property ${propertyId} already contains ${existingTenants} tenant records. Seed only an empty development property; existing data will not be deleted.`);
    }
    await TenantModel.insertMany(tenants.map((tenant) => ({ ...tenant, propertyId: propertyObjectId, rentalAgreement: null })));
    console.log(`Seeded ${tenants.length} tenants for property ${propertyId}.`);
} catch (error: unknown) {
    console.error("Failed to seed tenant data.", error);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
