
import type { Request, Response } from "express";
import * as ticketService from "../services/maintenance-ticket.service.js";
import * as ApiResponse from "../utils/ApiResponse.js";
import catchAsync from "../utils/catchAsync.js";
import ApiError from "../utils/ApiError.js";
import { httpStatus } from "../constants/httpStatus.js";
import { recordActivity } from "../services/activity-log.service.js";

export const createTicket = catchAsync(async (req: Request, res: Response) => {
    const tenantId = req.propertyContext?.tenantId;
    const propertyId = req.propertyContext?.propertyId;

    if (!tenantId || !propertyId) {
        throw new ApiError(
            httpStatus.FORBIDDEN,
            "This property membership is not linked to a tenant record.",
        );
    }

    const { body } = req.validated;
    const ticketInput = body as {
        subject: string;
        description: string;
    };

    const ticket = await ticketService.createTenantTicket(
        tenantId,
        propertyId,
        ticketInput,
    );

    await recordActivity({
        property_id: propertyId,
        actor_id: String(req.user!._id),
        actor_role: "tenant",
        action: "MAINTENANCE_TICKET_CREATED",
        description: `Created maintenance ticket "${ticketInput.subject}".`,
        target_type: "maintenance_ticket",
        target_id: ticket.ticketId,
    });

    return ApiResponse.created(
        res,
        ticket,
        "Maintenance ticket created successfully.",
    );
});

/**
 * Tenant-only: fetch complete maintenance request history.
 *
 * Returns request subject, description, status and timestamps.
 * Tenant identity and property context come from the
 * authenticated request, never from client-supplied IDs.
 */
export const getMyTickets = catchAsync(async (req: Request, res: Response) => {
    const tenantId = req.propertyContext?.tenantId;
    const propertyId = req.propertyContext?.propertyId;

    if (!tenantId || !propertyId) {
        throw new ApiError(
            httpStatus.FORBIDDEN,
            "This property membership is not linked to a tenant record.",
        );
    }

    const tickets = await ticketService.getMyTickets(
        tenantId,
        propertyId,
    );

    return ApiResponse.ok(
        res,
        tickets,
        "Maintenance tickets fetched successfully.",
    );
});

export const getAllTickets = catchAsync(async (req: Request, res: Response) => {
    const propertyId = req.propertyContext!.propertyId;

    const tickets = await ticketService.getAllTicketsForOwner(propertyId);

    return ApiResponse.ok(
        res,
        tickets,
        "Maintenance tickets fetched successfully.",
    );
});

export const updateTicketStatus = catchAsync(async (req: Request, res: Response) => {
    const { ticketId } = req.validated.params as {
        ticketId: string;
    };

    const { body } = req.validated;

    const updatedTicket = await ticketService.updateTicketStatus(
        ticketId,
        req.propertyContext!.propertyId,
        (
            body as {
                status: "open" | "in_progress" | "resolved" | "closed";
            }
        ).status,
    );

    await recordActivity({
        property_id: req.propertyContext!.propertyId,
        actor_id: String(req.user!._id),
        actor_role: "owner",
        action: "MAINTENANCE_TICKET_STATUS_UPDATED",
        description: `Updated maintenance ticket ${ticketId} to ${updatedTicket.status}.`,
        target_type: "maintenance_ticket",
        target_id: ticketId,
    });

    return ApiResponse.ok(
        res,
        updatedTicket,
        "Maintenance ticket status updated successfully.",
    );
});
