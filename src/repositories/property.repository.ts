import { Types } from "mongoose";
import PropertyModel from "../models/property.model.js";

export const createProperty = (data: { name: string; address?: string; createdBy: string }) =>
    PropertyModel.create({ name: data.name, address: data.address ?? "", createdBy: new Types.ObjectId(data.createdBy) });

export const findPropertyById = (propertyId: string) =>
    PropertyModel.findById(propertyId).lean();

export const deletePropertyById = (propertyId: string) =>
    PropertyModel.findByIdAndDelete(propertyId).lean();

export const findPropertiesByIds = (propertyIds: string[]) =>
    PropertyModel.find({ _id: { $in: propertyIds } }).sort({ name: 1 }).lean();
