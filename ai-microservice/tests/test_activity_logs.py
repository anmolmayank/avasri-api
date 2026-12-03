"""Tests for the activity-log microservice routes."""

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings


# Avoid running database startup and shutdown logic in endpoint unit tests.
# Include the internal credential required by the Activity Log router.
client = TestClient(
    app,
    headers={
        "X-Internal-Audit-Token": settings.internal_audit_token,
    },
)


def test_lists_only_the_requested_property_logs(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """The property filter must reach the service before data is read."""

    async def mock_list_activities(
        filters: dict[str, object], skip: int, limit: int
    ) -> tuple[list[dict[str, object]], int]:
        assert filters == {"property_id": "property-a"}
        assert skip == 5
        assert limit == 10
        return [
            {
                "_id": "log-a",
                "property_id": "property-a",
                "actor_id": "user-a",
                "actor_role": "owner",
                "action": "TENANT_CREATED",
                "description": "Created a tenant.",
                "created_at": datetime(2026, 1, 1, tzinfo=timezone.utc),
            }
        ], 1

    monkeypatch.setattr(
        "app.routers.activity_logs.list_activities", mock_list_activities
    )

    response = client.get(
        "/api/v1/activity-logs?property_id=property-a&skip=5&limit=10"
    )

    assert response.status_code == 200
    assert response.json()["items"][0]["property_id"] == "property-a"
    assert response.json()["total"] == 1


def test_returns_404_for_a_missing_log(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A missing ID produces a 404 response."""

    async def mock_find_activity(
        activity_id: str
    ) -> None:
        assert activity_id == "other-property-log"
        return None

    monkeypatch.setattr(
        "app.routers.activity_logs.find_activity", mock_find_activity
    )

    response = client.get(
        "/api/v1/activity-logs/other-property-log"
    )

    assert response.status_code == 404

