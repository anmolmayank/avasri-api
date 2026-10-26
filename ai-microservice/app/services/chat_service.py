"""Application-specific policy and orchestration for Avasri Assistant."""

from typing import Any, Literal

from app.clients.ollama_client import generate_ollama_response
from app.services.app_scope import is_avasri_related, is_greeting, resolve_navigation

Role = Literal["owner", "tenant"]

OFF_TOPIC_MESSAGE = (
    "I'm Avasri Assistant, so I can help only with using the Avasri property-management app "
    "— for example, tenants, rental agreements, maintenance tickets, accounts, and finding pages. "
    "Please ask an Avasri-related question."
)
WELCOME_MESSAGE = (
    "Hi! I'm Avasri Assistant. I can guide you around the app, explain the pages available to your role, "
    "and help you understand tenant, agreement, and maintenance workflows. What would you like to do in Avasri?"
)


async def generate_chat_response(message: str, role: Role) -> dict[str, Any]:
    """Reject off-topic input before model inference, then generate app-only help.

    Navigation is selected by deterministic, role-specific rules rather than by
    model-generated URLs. That prevents arbitrary routes from being displayed.
    """
    navigation = resolve_navigation(message, role)

    if is_greeting(message):
        return {"message": WELCOME_MESSAGE, "provider": "policy", "navigation": None}

    if not is_avasri_related(message):
        return {"message": OFF_TOPIC_MESSAGE, "provider": "policy", "navigation": None}

    response_text = await generate_ollama_response(message, role)
    return {"message": response_text, "provider": "ollama", "navigation": navigation}
