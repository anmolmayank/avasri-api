import * as tenantRepository from "../repositories/tenant.repository.js";
import * as ticketRepository from "../repositories/maintenance-ticket.repository.js";
import type { MaintenanceTicketStatus } from "../models/maintenance-ticket.model.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";

export const createTenantTicket = async (
    tenantId: string,
    propertyId: string,
    data: { subject: string; description: string },
) => {
    const tenant = await tenantRepository.findTenantById(tenantId, propertyId);
    if (!tenant) throw new ApiError(httpStatus.NOT_FOUND, "Tenant record not found in the selected property.");

    const ticket = await ticketRepository.createTicket({
        propertyId,
        tenantId,
        tenantName: tenant.tenantName,
        apartmentNumber: tenant.apartmentNumber,
        subject: data.subject,
        description: data.description,
    });
    return { ticketId: ticket._id.toString(), status: ticket.status };
};

export const getMyTicketStatuses = async (tenantId: string, propertyId: string) => {
    const tickets = await ticketRepository.findTicketsByTenantId(tenantId, propertyId);
    return tickets.map((ticket) => ({ ticketId: ticket._id.toString(), status: ticket.status }));
};

export const getAllTicketsForOwner = (propertyId: string) => ticketRepository.findAllTickets(propertyId);

export const updateTicketStatus = async (ticketId: string, propertyId: string, status: MaintenanceTicketStatus) => {
    const ticket = await ticketRepository.updateTicketStatus(ticketId, propertyId, status);
    if (!ticket) throw new ApiError(httpStatus.NOT_FOUND, "Maintenance ticket not found in the selected property.");
    return { ticketId: ticket._id.toString(), status: ticket.status, updatedAt: ticket.updatedAt };
};
