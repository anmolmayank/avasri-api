# Avasri Assistant: implementation and learning guide

## Goal

Avasri Assistant answers questions about using Avasri and can suggest a button that takes the user to the relevant page. It is not designed to answer general questions. This feature provides app-help text and navigation, not access to live property/tenant records.

## How the design works

```text
React ChatPage
  -> RTK Query baseApi (JWT + X-Property-Id)
  -> Node POST /api/v1/chat
       -> authenticate JWT
       -> resolve active property membership and role
       -> validate message
       -> FastAPI /api/v1/chat { message, role }
            -> deterministic scope gate
            -> Ollama /api/chat with an Avasri system prompt
            -> backend route allow-list
       <- { message, provider, navigation }
  <- standard Node API response envelope
React shows response and optional navigation button
```

## Why each layer exists

- **Route/middleware (Node):** verifies who is signed in and which selected property membership is active. The role comes from the database, not the browser body.
- **Zod (Node):** validates the public request shape and rejects empty or very long messages.
- **Scope gate (Python):** rejects common unrelated topics before asking Ollama to generate text. This saves inference time and gives predictable refusals.
- **System prompt (Python/Ollama):** tells the model the assistant's purpose, role-specific limits, and which features are actually supported.
- **Navigation resolver (Python):** selects only known paths for Owner or Tenant. The model never returns the path to navigate to.
- **React button:** displays the returned label and uses React Router to navigate. Existing route guards still protect the page.

## Changed files

### Frontend repository (`avasri-web`)

- `src/features/chat/components/ChatPage.tsx` — displays policy-aware welcome copy and the optional navigation button.
- `src/features/chat/components/ChatWidget.tsx` — names the widget Avasri Assistant.
- `src/features/chat/models/chat.models.ts` — types the optional navigation result.
- `docs/REACT_AI_CHATBOT_INTEGRATION.md` — documents request flow, policy, and verification.

### Backend repository (`avasri-api`)

- `src/routes/chat.routes.ts` — requires authenticated, selected-property membership and documents the header.
- `src/controllers/chat.controller.ts` — passes the server-resolved role to the service.
- `src/services/chat.service.ts` and `src/types/chat.types.ts` — define the typed internal request and response.
- `ai-microservice/app/schemas.py` — validates `role` and formalizes optional navigation in the response.
- `ai-microservice/app/services/app_scope.py` — contains the domain gate, system prompt, and route allow-lists.
- `ai-microservice/app/services/chat_service.py` — applies the policy before calling Ollama.
- `ai-microservice/app/clients/ollama_client.py` — calls Ollama's `/api/chat` endpoint with separate system and user messages.
- `ai-microservice/app/main.py` — returns the expanded API response.
- `ai-microservice/tests/test_app_scope.py` and `tests/test_chat.py` — cover common scope, greeting, role, and navigation cases.

## Try these manual test cases

| Signed-in role | Message | Expected result |
|---|---|---|
| Owner | `How do I add a tenant?` | App-specific explanation and **Open Tenants** button. |
| Owner | `Where are rental agreements?` | Guide to the agreement page and **Open Rental Agreements**. |
| Tenant | `How do I raise a maintenance ticket?` | Guide to creating a request and **Create a Maintenance Request**. |
| Tenant | `Where can I find my agreement?` | Guide to **My Agreement**. |
| Either | `Who won the cricket match?` | Fixed Avasri-only refusal; Ollama is not called. |
| Either | `Hello!` | Fixed welcome message; Ollama is not called. |

## Run checks

Python microservice, from `ai-microservice` (dependencies and `.env` must be present):

```bash
PYTHONPATH=. pytest -q tests/test_app_scope.py tests/test_chat.py
```

Node API from the backend root:

```bash
npm run check
```

Frontend from the frontend root:

```bash
npm run check
```

## Honest limitation / next learning step

The scope gate uses a finite list of known words and common off-topic subjects. It is deterministic and testable, but it cannot semantically understand every possible message. The prompt is a second guardrail, not an absolute guarantee. Improve it by maintaining a canonical app-help knowledge base and adding regression tests for borderline questions and prompt-injection attempts.

The assistant is not connected to live data and cannot create/update tenant, agreement, or ticket records by itself. If live-data answers or actions are added later, implement them as explicit backend tools with role checks, property scoping, input validation, and audit logging; never let the model call database functions directly.
