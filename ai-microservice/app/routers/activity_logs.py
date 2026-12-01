
"""
HTTP routes for creating and retrieving activity logs.
"""

from typing import Any

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status

from app.schemas import (
    ActivityLogCreate,
    ActivityLogListResponse,
    ActivityLogResponse,
)
from app.services.activity_log_service import (
    create_activity,
    find_activity,
    list_activities,
)
from app.config import settings


def require_internal_audit_token(
    token: str | None = Header(default=None, alias="X-Internal-Audit-Token"),
) -> None:
    """Reject direct audit access when a shared Node-to-FastAPI token is configured."""

    if settings.internal_audit_token and token != settings.internal_audit_token:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid audit-service credential.")


# All routes in this router share the same URL prefix and Swagger tag.
router = APIRouter(
    prefix="/api/v1/activity-logs",
    tags=["Activity Logs"],
    dependencies=[Depends(require_internal_audit_token)],
)


def serialize_activity(
    document: dict[str, Any],
) -> dict[str, Any]:
    """
    Convert a MongoDB document into the API response representation.

    MongoDB uses _id/ObjectId internally. The public API uses id/string.
    """

    return {
        "id": str(document["_id"]),
        "property_id": document.get("property_id"),
        # Legacy records used user_id and did not snapshot a role. Preserve
        # their history safely while all newly written events use actor_*.
        "actor_id": document.get("actor_id", document.get("user_id", "unknown")),
        "actor_role": document.get("actor_role", "unassigned"),
        "action": document["action"],
        "description": document["description"],
        "target_type": document.get("target_type"),
        "target_id": document.get("target_id"),
        "created_at": document["created_at"],
    }


@router.post(
    "",
    response_model=ActivityLogResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an activity log",
)
async def create_activity_endpoint(
    request: ActivityLogCreate,
) -> dict[str, Any]:
    """Validate the request, create the record, and return it."""

    # Pydantic has already validated the incoming JSON body.
    activity_data = request.model_dump()

    # Delegate business and database work to their respective layers.
    document = await create_activity(activity_data)

    # Return only the fields the API is intended to expose.
    return serialize_activity(document)


@router.get(
    "",
    response_model=ActivityLogListResponse,
    summary="List activity logs",
)
async def list_activity_logs(
    property_id: str | None = Query(default=None, max_length=100),
    actor_id: str | None = Query(default=None, max_length=100),
    actor_role: str | None = Query(default=None, max_length=40),
    action: str | None = Query(default=None, max_length=100),
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
) -> dict[str, Any]:
    """Return the newest activity logs, with pagination."""

    # Build only explicit filters so an Admin can request all events.
    filters = {
        key: value
        for key, value in {
            "property_id": property_id,
            "actor_id": actor_id,
            "actor_role": actor_role,
            "action": action,
        }.items()
        if value is not None
    }
    documents, total = await list_activities(
        filters=filters,
        skip=skip,
        limit=limit,
    )

    return {
        "items": [serialize_activity(document) for document in documents],
        "total": total,
    }


@router.get(
    "/{activity_id}",
    response_model=ActivityLogResponse,
    summary="Get an activity log by ID",
)
async def get_activity_log(
    activity_id: str,
) -> dict[str, Any]:
    """Return one activity log or report that it was not found."""

    document = await find_activity(activity_id)

    # Invalid ObjectIds and valid IDs without matching documents
    # both produce a consistent 404 response.
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Activity log not found.",
        )

    return serialize_activity(document)
