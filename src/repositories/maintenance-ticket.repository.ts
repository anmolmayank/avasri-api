import { Types } from "mongoose";
import MaintenanceTicketModel from "../models/maintenance-ticket.model.js";
import type { MaintenanceTicketStatus } from "../models/maintenance-ticket.model.js";

export const createTicket = (data: {
    propertyId: string;
    tenantId: string;
    tenantName: string;
    apartmentNumber: string;
    subject: string;
    description: string;
}) => MaintenanceTicketModel.create({
    ...data,
    propertyId: new Types.ObjectId(data.propertyId),
    tenantId: new Types.ObjectId(data.tenantId),
});

/** Owner-only: results are restricted to the selected property. */
export const findAllTickets = (propertyId: string) =>
    MaintenanceTicketModel.find({ propertyId }).sort({ createdAt: -1 }).lean();

/** Tenant-only: caller maps results to status-only DTOs. */
export const findTicketsByTenantId = (tenantId: string, propertyId: string) =>
    MaintenanceTicketModel.find({ tenantId, propertyId }).sort({ createdAt: -1 }).lean();

export const updateTicketStatus = (ticketId: string, propertyId: string, status: MaintenanceTicketStatus) =>
    MaintenanceTicketModel.findOneAndUpdate(
        { _id: ticketId, propertyId },
        { status },
        { new: true, runValidators: true },
    ).lean();
