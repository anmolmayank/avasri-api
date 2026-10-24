import { beforeEach, describe, expect, it, vi } from "vitest";
import * as tenantRepository from "../../repositories/tenant.repository.js";
import * as ticketRepository from "../../repositories/maintenance-ticket.repository.js";
import * as ticketService from "../../services/maintenance-ticket.service.js";

describe("Maintenance ticket property isolation", () => {
    beforeEach(() => vi.restoreAllMocks());

    it("creates tickets from the tenant record and carries the selected property ID", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue({
            _id: "tenant-1", propertyId: "property-1", tenantName: "Tenant One", apartmentNumber: "A-101", monthlyRent: 22000, rentalAgreement: null,
        } as any);
        vi.spyOn(ticketRepository, "createTicket").mockResolvedValue({ _id: { toString: () => "ticket-1" }, status: "open" } as any);

        const result = await ticketService.createTenantTicket("tenant-1", "property-1", { subject: "Leak", description: "Sink leaking" });
        expect(tenantRepository.findTenantById).toHaveBeenCalledWith("tenant-1", "property-1");
        expect(ticketRepository.createTicket).toHaveBeenCalledWith(expect.objectContaining({ propertyId: "property-1", tenantId: "tenant-1", tenantName: "Tenant One", apartmentNumber: "A-101" }));
        expect(result).toEqual({ ticketId: "ticket-1", status: "open" });
    });

    it("does not return a tenant record from another property", async () => {
        vi.spyOn(tenantRepository, "findTenantById").mockResolvedValue(null);
        const createSpy = vi.spyOn(ticketRepository, "createTicket");
        await expect(ticketService.createTenantTicket("tenant-1", "property-2", { subject: "Leak", description: "Sink leaking" })).rejects.toThrow("Tenant record not found in the selected property.");
        expect(createSpy).not.toHaveBeenCalled();
    });

    it("scopes Owner ticket listing and status updates to the selected property", async () => {
        vi.spyOn(ticketRepository, "findAllTickets").mockResolvedValue([] as any);
        await ticketService.getAllTicketsForOwner("property-1");
        expect(ticketRepository.findAllTickets).toHaveBeenCalledWith("property-1");

        vi.spyOn(ticketRepository, "updateTicketStatus").mockResolvedValue({ _id: { toString: () => "ticket-1" }, status: "resolved", updatedAt: new Date() } as any);
        const result = await ticketService.updateTicketStatus("ticket-1", "property-1", "resolved");
        expect(ticketRepository.updateTicketStatus).toHaveBeenCalledWith("ticket-1", "property-1", "resolved");
        expect(result.status).toBe("resolved");
    });
});
