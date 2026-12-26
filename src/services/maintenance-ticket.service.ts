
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
    const tenant = await tenantRepository.findTenantById(
        tenantId,
        propertyId,
    );

    if (!tenant) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Tenant record not found in the selected property.",
        );
    }

    const ticket = await ticketRepository.createTicket({
        propertyId,
        tenantId,
        tenantName: tenant.tenantName,
        apartmentNumber: tenant.apartmentNumber,
        subject: data.subject,
        description: data.description,
    });

    return {
        ticketId: ticket._id.toString(),
        status: ticket.status,
    };
};

/**
 * Fetch complete maintenance request details for the
 * authenticated tenant within the selected property.
 *
 * Tenant isolation is enforced by querying with both
 * tenantId and propertyId.
 *
 * Only tenant-facing fields are returned.
 */
export const getMyTickets = async (
    tenantId: string,
    propertyId: string,
) => {
    const tickets = await ticketRepository.findTicketsByTenantId(
        tenantId,
        propertyId,
    );

    return tickets.map((ticket) => ({
        ticketId: ticket._id.toString(),
        subject: ticket.subject,
        description: ticket.description,
        status: ticket.status,
        createdAt: ticket.createdAt,
        updatedAt: ticket.updatedAt,
    }));
};

/**
 * Owner-only: fetch all maintenance tickets
 * belonging to the selected property.
 */
export const getAllTicketsForOwner = (propertyId: string) =>
    ticketRepository.findAllTickets(propertyId);

/**
 * Update a maintenance ticket status.
 * Property ownership and ticket association are validated
 * by the repository query and route authorization.
 */
export const updateTicketStatus = async (
    ticketId: string,
    propertyId: string,
    status: MaintenanceTicketStatus,
) => {
    const ticket = await ticketRepository.updateTicketStatus(
        ticketId,
        propertyId,
        status,
    );

    if (!ticket) {
        throw new ApiError(
            httpStatus.NOT_FOUND,
            "Maintenance ticket not found in the selected property.",
        );
    }

    return {
        ticketId: ticket._id.toString(),
        status: ticket.status,
        updatedAt: ticket.updatedAt,
    };
};
