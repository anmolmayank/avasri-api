
"""
Pydantic schemas for request validation and API responses.

Schemas define the public data contract of this microservice.
They are separate from the MongoDB document representation.
"""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    """Validated request sent only by the authenticated Node API."""

    message: str = Field(
        min_length=1,
        max_length=2000,
        description="The user's Avasri-related question",
    )
    role: Literal["owner", "tenant"] = Field(
        description="Role resolved by the Node API from the active property membership",
    )


class ChatNavigation(BaseModel):
    """A trusted, allow-listed in-app destination suggested by the backend."""

    label: str = Field(min_length=1, max_length=60)
    path: str = Field(min_length=1, max_length=120)


class ChatResponse(BaseModel):
    """Response displayed by the React chat interface."""

    message: str
    provider: str
    navigation: ChatNavigation | None = None


class ActivityLogCreate(BaseModel):
    """Immutable audit-event fields supplied by the trusted Node API."""

    property_id: str | None = Field(default=None, max_length=100)

    actor_id: str = Field(
        min_length=1,
        max_length=100,
        description="Identifier of the authenticated actor",
    )

    actor_role: str = Field(min_length=1, max_length=40)

    action: str = Field(
        min_length=1,
        max_length=100,
        description="Short name of the activity",
    )

    description: str = Field(
        min_length=1,
        max_length=500,
        description="Details about the activity",
    )

    target_type: str | None = Field(default=None, max_length=100)
    target_id: str | None = Field(default=None, max_length=100)


class ActivityLogResponse(BaseModel):
    """Fields returned to the API client after reading a log."""

    id: str = Field(
        description="String representation of the MongoDB document ID",
    )

    property_id: str | None
    actor_id: str
    actor_role: str
    action: str
    description: str
    target_type: str | None
    target_id: str | None
    created_at: datetime


class ActivityLogListResponse(BaseModel):
    """A page of immutable audit events and its total matching records."""

    items: list[ActivityLogResponse]
    total: int = Field(ge=0)
