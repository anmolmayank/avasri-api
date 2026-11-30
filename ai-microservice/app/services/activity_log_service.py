
"""
Business operations for activity logs.

Keep business rules here rather than placing them in HTTP routes
or mixing them with MongoDB query code.
"""

import asyncio
from typing import Any

from app.repositories.activity_log_repository import (
    create_activity_log,
    count_activity_logs,
    get_activity_log_by_id,
    get_activity_logs,
)


async def create_activity(
    activity_data: dict[str, Any],
) -> dict[str, Any]:
    """Create an activity log through the repository."""

    return await create_activity_log(activity_data)


async def list_activities(
    filters: dict[str, Any],
    skip: int = 0,
    limit: int = 20,
) -> tuple[list[dict[str, Any]], int]:
    """Retrieve a paginated list of activities."""

    documents, total = await asyncio.gather(
        get_activity_logs(filters=filters, skip=skip, limit=limit),
        count_activity_logs(filters),
    )
    return documents, total


async def find_activity(
    activity_id: str,
) -> dict[str, Any] | None:
    """Find a single activity by ID."""

    return await get_activity_log_by_id(activity_id)
