import { afterEach, describe, expect, it, vi } from "vitest";

import {
    getActivityLogs,
    recordActivity,
} from "../../services/activity-log.service.js";

describe("Activity log service", () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.restoreAllMocks();
    });

    it("sends only explicit Admin filters to the internal audit service", async () => {
        const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
            items: [], total: 0,
        }), { status: 200 }));
        vi.stubGlobal("fetch", fetchMock);

        await getActivityLogs({
            propertyId: "property-1",
            actorRole: "tenant",
            limit: 10,
        });

        const requestUrl = String(fetchMock.mock.calls[0]?.[0]);
        expect(requestUrl).toContain("property_id=property-1");
        expect(requestUrl).toContain("actor_role=tenant");
        expect(requestUrl).toContain("limit=10");
        expect(requestUrl).not.toContain("actor_id=");
    });

    it("keeps successful business operations independent of audit-service availability", async () => {
        vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("unavailable")));
        const logError = vi.spyOn(console, "error").mockImplementation(() => {});

        await expect(recordActivity({
            actor_id: "user-1",
            actor_role: "owner",
            action: "TENANT_CREATED",
            description: "Created a tenant.",
        })).resolves.toBe(false);
        expect(logError).toHaveBeenCalledWith(
            "Failed to persist activity log.",
            { action: "TENANT_CREATED", error: "unavailable" },
        );
    });
});
