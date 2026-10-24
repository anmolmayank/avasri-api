/** A property managed in EstateFlow. */
import { model, Schema, Types, type HydratedDocument } from "mongoose";

export interface Property {
    name: string;
    address: string;
    createdBy: Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}
export type PropertyDocument = HydratedDocument<Property>;

const propertySchema = new Schema<Property>(
    {
        name: { type: String, required: true, trim: true, minlength: 2, maxlength: 120 },
        address: { type: String, default: "", trim: true, maxlength: 500 },
        createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    },
    { timestamps: true, versionKey: false },
);

export default model<Property>("Property", propertySchema);
