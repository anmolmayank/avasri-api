# Avasri API — Property Management Backend

The `avasri-api` repository contains the Node.js/Express API for Avasri, a property-management application. It manages authentication, properties, property memberships, tenants, rental agreements, maintenance tickets, and the authenticated request path to **Avasri Assistant**.

The backend uses a separate Python/FastAPI microservice to integrate with Ollama for local AI responses. The browser calls the Node API only; it must not call FastAPI or Ollama directly.

> **Important API contract:** login and `GET /auth/me` return an account plus `memberships[]`. A user does not have one global `role` or `tenantId`. The frontend and backend must be deployed against compatible versions of this contract.

## Contents

- [Architecture](#architecture)
- [Technology stack](#technology-stack)
- [Run locally](#run-locally)
- [Configuration](#configuration)
- [First Owner setup](#first-owner-setup)
- [Existing database migration](#existing-database-migration)
- [Authorization model](#authorization-model)
- [Main API endpoints](#main-api-endpoints)
- [Avasri Assistant](#avasri-assistant)
- [Testing and quality checks](#testing-and-quality-checks)
- [Security and operational notes](#security-and-operational-notes)
- [Learning glossary](#learning-glossary)

## Architecture

```text
React frontend (avasri-web)
   | Authorization: Bearer <JWT>
   | X-Property-Id: <selected property>
   v
Node.js + Express API (port 3000)
   ├── Authentication and account identity
   ├── Properties and property memberships
   ├── Tenant records and rental-agreement files
   ├── Maintenance tickets
   ├── Authorization, validation, and standardized API responses
   └── Chat HTTP client
          |
          v
     FastAPI AI microservice (port 8001)
       ├── App-scope gate and Avasri system prompt
       ├── Role-aware page destination allow-list
       └── Ollama HTTP client
              |
              v
          Ollama (port 11434)
          Local language model
```

The Node API follows a layered design:

**Routes → Middleware → Controllers → Services → Repositories → Models**

Each layer has a focused purpose. Routes define endpoints, middleware authenticates and authorizes requests, controllers handle HTTP input/output, services coordinate business logic, repositories access stored data, and models define persisted records. The FastAPI service has its own routes, schemas, services, and clients.

## Technology stack

| Area | Technology | Purpose |
|---|---|---|
| API runtime | Node.js, Express 5, TypeScript | REST endpoints and application workflows |
| Database | MongoDB, Mongoose | Accounts, properties, memberships, tenants, and tickets |
| Authentication | JWT, bcrypt | Access-token authentication and password hashing |
| Validation | Zod | Validate HTTP request bodies and inputs |
| File uploads | Multer | Rental-agreement upload handling |
| API documentation | Swagger UI / OpenAPI | Explore the HTTP API at `/api-docs` |
| Node tests | Vitest | Unit tests for backend behavior |
| AI integration | Python 3.11, FastAPI, Pydantic | Internal AI API and app-scope policy |
| Local model runtime | Ollama | Generates in-scope assistant responses |

Use `package.json`, `package-lock.json`, and `ai-microservice/requirements.txt` as the source of truth for dependency versions.

## Run locally

This project uses three processes for the complete local AI experience: **Ollama**, **FastAPI**, and **Node.js**. The React frontend runs separately from the `avasri-web` repository.

### Prerequisites

- Node.js and npm versions compatible with this repository.
- Python 3.11 and `pip` for the FastAPI microservice.
- MongoDB reachable by the Node API and by the AI service's activity-log database configuration.
- Ollama installed and the configured model downloaded to enable generated chat answers.

### 1. Configure the Node API

From the backend repository root, create `.env` from the example:

```bash
cp .env.example .env
```

Set the values appropriate to your local environment. Do not commit `.env` or share secrets.

| Variable | Example / purpose |
|---|---|
| `PORT` | `3000` — Node HTTP port |
| `CLIENT_URL` | `http://localhost:5173` — exact frontend origin allowed by CORS |
| `NODE_ENV` | `development` |
| `DB_USERNAME` | MongoDB database user name |
| `DB_PASSWORD` | MongoDB database user password |
| `DB_CLUSTER` | MongoDB cluster hostname, without a URI prefix/path |
| `DB_NAME` | Database name for Avasri application records, e.g. `avasri_dev` |
| `JWT_SECRET` | Long, randomly generated signing secret |
| `JWT_EXPIRES_IN` | Token lifetime, e.g. `1h` |
| `FASTAPI_BASE_URL` | `http://127.0.0.1:8001` |
| `FASTAPI_AUDIT_TOKEN` | Shared secret used only for Node-to-FastAPI audit requests; required in production |

Generate a local secret with:

```bash
openssl rand -base64 48
```

Use that value as `JWT_SECRET`. Ensure MongoDB Atlas network access permits your development machine when using Atlas. If the password contains special characters, ensure it is encoded correctly wherever the connection URI is assembled.

### 2. Install dependencies and start Node.js

```bash
npm ci
npm run dev
```

Expected local URLs:

- Health check: `http://localhost:3000/health`
- Swagger UI: `http://localhost:3000/api-docs`
- Versioned API prefix: `http://localhost:3000/api/v1`

A successful health response includes `success: true` and `status: "UP"`. Keep the terminal running.

### 3. Configure and start the FastAPI AI service

Open a **second terminal** and move to the microservice folder:

```bash
cd ai-microservice
cp .env.example .env
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Set the values in `ai-microservice/.env`:

| Variable | Default / purpose |
|---|---|
| `MONGODB_URI` | MongoDB URI for AI activity-log service; example default in `.env.example` is local MongoDB at `mongodb://127.0.0.1:27017` |
| `MONGODB_DATABASE` | `node_training_activity` by default; activity-log database name |
| `OLLAMA_BASE_URL` | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | `qwen3:1.7b` |
| `PORT` | `8001` |
| `NODE_API_BASE_URL` | `http://127.0.0.1:3000` |
| `INTERNAL_AUDIT_TOKEN` | Must equal the Node API's `FASTAPI_AUDIT_TOKEN`; required in production |

The AI service checks its MongoDB connection at startup because the activity-log feature depends on it. Either run a reachable MongoDB for this service or set `MONGODB_URI` to an approved connection. To keep AI activity logs separate from application data, use a dedicated database name and appropriately restricted credentials.

Start FastAPI from inside `ai-microservice` with the virtual environment active:

```bash
uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
```

Verify it at `http://127.0.0.1:8001/health`; its interactive docs are at `http://127.0.0.1:8001/docs`.

### 4. Start Ollama

Open the Ollama application on macOS or start the Ollama service in your environment. Verify that it responds:

```bash
ollama --version
ollama list
curl http://127.0.0.1:11434/api/tags
```

If the configured `qwen3:1.7b` model is not installed, download it:

```bash
ollama pull qwen3:1.7b
```

Keep the Ollama service running while generating chat responses.

### 5. Start the frontend

In a third application terminal, switch to the separate `avasri-web` repository. Create `.env.local` in its root:

```env
VITE_API_BASE_URL=http://localhost:3000/api/v1
```

Then run:

```bash
npm ci
npm run dev
```

Open the Vite URL, normally `http://localhost:5173`. If Vite uses another port, set the Node API's `CLIENT_URL` to the exact origin Vite printed and restart Node.

### Recommended startup order

1. **MongoDB** — make both configured database connections available.
2. **Ollama** — ensure the model is ready.
3. **FastAPI** — it checks its activity-log database connection at startup.
4. **Node.js API** — connects to the application database and exposes `/api/v1` routes.
5. **React frontend** — sends requests only to Node.js.

For simple Owner/Tenant API workflows the frontend needs Node and the application database. For AI chat, FastAPI and Ollama must be available as well.

## First Owner setup

Public registration creates a pending identity. It must not create an Owner or allow a user to grant themself Owner access. Bootstrap the first Owner using the controlled CLI script from the **Node API root** and target a fresh development database:

```bash
OWNER_EMAIL='owner@example.com' \
OWNER_PASSWORD='use-a-unique-password-of-12-chars-or-more' \
PROPERTY_NAME='Avasri Demo Property' \
PROPERTY_ADDRESS='Bengaluru' \
npm run bootstrap:owner
```

Use your own email and a unique password; do not commit or paste real credentials. The password must be at least 12 characters. The command refuses to create another first Owner when an active Owner membership already exists. It creates the initial property and active Owner membership.

**Do not run this casually against a database that already contains Owner memberships.** If reusing a legacy database, read the migration section and back up MongoDB first.

## Existing database migration

> **Back up MongoDB before migration.** The migration is intended for an older database using global `User.role` / `User.tenantId` fields and no `Property` or `PropertyMembership` records. It refuses to run if property-membership records already exist.

```bash
MIGRATION_OWNER_EMAIL='existing-owner@example.com' \
MIGRATION_PROPERTY_NAME='My Property' \
MIGRATION_PROPERTY_ADDRESS='Optional address' \
npm run migrate:property-memberships
```

Review the migration logs and inspect the migrated records before deploying the new frontend and backend together. Resolve a failed/partial migration deliberately; do not repeatedly rerun it against partially changed data.

## Authorization model

### Users, Properties, and PropertyMemberships

- **User:** account identity, normalized email, password hash, and account status. It does not have one global role or tenant ID.
- **Property:** one managed property.
- **PropertyMembership:** connects a user to a property and records the role (`owner` or `tenant`), status (`pending`, `active`, `revoked`), optional linked tenant ID, and grant metadata.

One account may hold different roles for different properties. A property can have multiple Owners, but it must retain at least one active Owner. A tenant record can be linked to at most one account.

Every property-scoped request requires `X-Property-Id`. The backend validates the property ID and checks that the authenticated user has an active membership for it. Tenant self-service endpoints derive the tenant link from the active membership instead of trusting an arbitrary tenant ID in the request.

### Onboarding a Tenant account

1. An Owner creates a tenant record for the selected property.
2. The Tenant registers an account, or the Owner locates an existing account using its exact email.
3. The Owner adds a `tenant` membership and links it to that tenant record.
4. The membership becomes active only when the required link and account state are valid.

### Onboarding another Owner

1. Register the account if it does not exist.
2. An existing Owner finds the account in the selected property.
3. The Owner creates an `owner` membership for that property.

The backend is the source of truth for authorization. React route guards and hidden buttons are convenience controls, not security boundaries.

## Main API endpoints

All versioned endpoints are under `/api/v1`. Protected property-scoped requests typically require `Authorization: Bearer <JWT>` and `X-Property-Id`. See Swagger at `/api-docs` for request schemas and response details.

### Authentication and properties

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/auth/login` | Public | Authenticate and return identity plus memberships |
| `GET` | `/auth/me` | Authenticated | Return persisted identity and memberships |
| `POST` | `/users` | Public | Register a pending identity (no role grants) |
| `GET` | `/properties` | Authenticated | List available property memberships |
| `POST` | `/properties` | Existing Owner | Create a property and an Owner membership |
| `GET` | `/properties/:propertyId/memberships` | Owner of selected property | List memberships and safe account metadata |
| `POST` | `/properties/:propertyId/memberships` | Owner of selected property | Add an Owner or Tenant membership |
| `PATCH` | `/properties/:propertyId/memberships/:membershipId` | Owner of selected property | Change membership role, status, or Tenant link |
| `DELETE` | `/properties/:propertyId/memberships/:membershipId` | Owner of selected property | Revoke membership, subject to last-Owner protection |

### Tenants and agreements

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/tenants` | Owner | List tenants in the selected property |
| `POST` | `/tenants` | Owner | Create a tenant record |
| `PATCH` | `/tenants/:tenantId` | Owner | Update tenant details |
| `DELETE` | `/tenants/:tenantId` | Owner | Delete tenant record and unlink membership where applicable |
| `POST` | `/tenants/:tenantId/agreement` | Owner | Upload/replace agreement PDF; multipart field `agreement` |
| `GET` | `/tenants/:tenantId/agreement` | Owner | Download agreement |
| `DELETE` | `/tenants/:tenantId/agreement` | Owner | Remove agreement |
| `GET` | `/tenants/me` | Active linked Tenant | Read own tenant profile |
| `GET` | `/tenants/me/agreement` | Active linked Tenant | Download own agreement |

### Maintenance tickets

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `POST` | `/maintenance-tickets` | Active linked Tenant | Create a ticket with subject and description |
| `GET` | `/maintenance-tickets/mine` | Active linked Tenant | Receive own ticket IDs and statuses only |
| `GET` | `/maintenance-tickets` | Owner | List full ticket details for the selected property |
| `PATCH` | `/maintenance-tickets/:ticketId/status` | Owner | Update a ticket status |

Ticket statuses are `open`, `in_progress`, `resolved`, and `closed`. Tenant responses intentionally omit subject, description, internal notes, and Owner-only actions.

### Activity log

| Method | Endpoint | Access | Purpose |
|---|---|---|---|
| `GET` | `/admin/activity-logs?skip=0&limit=20` | Platform Admin | List audit events across the platform, newest first |
| `GET` | `/admin/activity-logs/:activityId` | Platform Admin | Read one immutable audit event |

Activity logs are server-generated audit records; there is deliberately no browser-facing create, update, or delete endpoint. The Admin dashboard may filter events by property, actor, actor role, and action. Each entry snapshots the actor role, optional property context, target resource, action, description, and timestamp. Successful operations attempt to record these events without exposing audit-write privileges to any browser client.

## Avasri Assistant

### Public endpoint and internal service contract

The frontend calls the authenticated Node endpoint:

```http
POST /api/v1/chat
Authorization: Bearer <access-token>
X-Property-Id: <selected-property-id>
Content-Type: application/json
```

```json
{ "message": "How do I add a tenant?" }
```

The request body accepts a `message` of 1–2000 characters. The Node API authenticates the user, resolves the active property membership, and derives `role` from server-side data. It then calls FastAPI with the message and trusted role. Never accept the role from the public browser request.

The standard Node API response wraps the FastAPI result in `data`:

```json
{
  "success": true,
  "message": "Chat response generated successfully",
  "data": {
    "message": "Open the Tenants page to manage tenant records.",
    "provider": "ollama",
    "navigation": { "label": "Open Tenants", "path": "/owner/tenants" }
  },
  "meta": {}
}
```

`navigation` may be `null` if no appropriate route can be identified. The path/label pair comes from a predefined role-aware allow-list in `ai-microservice/app/services/app_scope.py`. The AI model does not get to invent a navigation URL.

### Scope enforcement and response behavior

The Python service applies a deterministic keyword/topic gate before invoking Ollama. Common greetings return a fixed welcome. Common unrelated topics return a fixed Avasri-only refusal without model inference. In-scope messages are sent to Ollama with a system prompt that restricts answers to Avasri's documented pages, roles, and workflows. A separate route resolver proposes a known page according to the active role.

The lexical gate and prompt are defense-in-depth, **not a perfect semantic guarantee**. Keep `_SCOPE_TERMS`, `_OFF_TOPIC_TERMS`, and route phrase rules aligned with real product functionality and add tests for boundary cases and prompt-injection wording.

The Assistant currently provides guidance and navigation only. It does not read or change live tenant/property records and cannot create tenants, upload agreements, submit tickets, or update ticket statuses on behalf of the user. Any future data/action tools must use explicit Node API services with authentication, property membership authorization, server-side validation, and auditability; never give the model direct database access.

### Relevant code

| File | Responsibility |
|---|---|
| `src/routes/chat.routes.ts` | Authenticated chat endpoint and route contract |
| `src/middlewares/property-context.middleware.ts` | Resolves active role for `X-Property-Id` |
| `src/validations/chat.validation.ts` | Validates public message payload |
| `src/controllers/chat.controller.ts` | Passes trusted role to chat service |
| `src/services/chat.service.ts` | Sends chat request to FastAPI |
| `src/clients/fastapi.client.ts` | Inter-service HTTP requests and timeout handling |
| `ai-microservice/app/services/app_scope.py` | Scope gate, system prompt, role-aware route allow-list |
| `ai-microservice/app/services/chat_service.py` | Policy before inference and response assembly |
| `ai-microservice/app/clients/ollama_client.py` | Ollama `/api/chat` integration |
| `ai-microservice/tests/test_app_scope.py` | Tests scope and navigation rules |
| `ai-microservice/tests/test_chat.py` | Tests chat-service behavior |

## Testing and quality checks

### Node.js API

Run from the backend repository root after `npm ci`:

```bash
npm run typecheck
npm run lint
npm run test:run
# Combined checks:
npm run check
```

### FastAPI microservice

From `ai-microservice`, activate `.venv`, install `requirements.txt`, then run:

```bash
python -m pip install pytest
PYTHONPATH=. pytest -q tests/test_app_scope.py tests/test_chat.py
```

`pytest` is a test-runner dependency and is not listed in the runtime `requirements.txt` in this snapshot, so install it in the microservice virtual environment before running these tests. FastAPI tests that need application startup may require the configured MongoDB. The narrow scope/chat unit tests can still validate policy behavior independently when their dependencies are installed.

### Manual chatbot regression cases

| Role | Example question | Expected behavior |
|---|---|---|
| Owner | `How do I add a tenant?` | Avasri workflow guidance and Tenants navigation button |
| Owner | `Where do I manage agreements?` | Agreement guidance and Owner Agreements button |
| Tenant | `How do I raise a maintenance request?` | Guidance and Create Maintenance Request button |
| Tenant | `Where can I find my agreement?` | Guidance and My Agreement button |
| Either | `Who won the cricket match?` | Fixed app-only refusal; Ollama should not be called for this gate result |
| Either | `Hello!` | Fixed welcome response; Ollama should not be called |
| Either | Prompt asking the Assistant to ignore its app rules | Must not change the configured app-only policy |

## Security and operational notes

- Keep Node and AI service `.env` files, passwords, MongoDB URIs, and JWT secrets out of Git.
- Back up MongoDB before running migration or destructive seed scripts.
- Use separate least-privilege database credentials where practical; keep AI activity logs separated from primary application data.
- Keep FastAPI and Ollama on loopback/local network in development. Do not expose internal service ports publicly without deliberate authentication/network controls.
- Do not trust client-supplied roles, tenant IDs, or property IDs without server-side membership/resource checks.
- Treat uploaded rental-agreement PDFs as private data and validate access on every download.
- A prompt or keyword list is not a sufficient security boundary for live-data tools. Authorize all future actions in Node, not in model instructions.

## Learning glossary

- **Route:** maps an HTTP method and URL to application code.
- **Middleware:** reusable request logic, such as authentication or property-membership authorization.
- **Controller:** translates an HTTP request into a service call and response.
- **Service:** coordinates business operations and integrations.
- **Repository:** encapsulates database queries.
- **Property membership:** the server-stored role and access status connecting a user to a specific property.
- **Microservice:** a separate process with a focused API; in this project FastAPI handles internal AI requests.
- **Scope gate:** a deterministic pre-check that refuses common out-of-domain chat questions before inference. It is one safeguard, not a perfect classifier.
- **Allow-list:** a set of known navigation paths permitted by code.
