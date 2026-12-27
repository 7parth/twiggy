# Twiggy architecture

## Request flow

```mermaid
flowchart LR
    Web[Web client] -->|Session cookies| Next[Next.js frontend]
    Next <-->|Session & JWT| Auth[Neon Auth]
    Next -->|BACKEND_URL binding + JWT| API[FastAPI backend]
    API --> Genie[LangGraph agent]
    Genie -->|Typed plan only| Providers["Groq → Google → Sarvam → NVIDIA"]
    Genie -->|Streamable HTTP via /mcp| MCP[Twiggy MCP server]
    Other[External MCP assistant] -->|Bearer tw_ token| MCP
    MCP -->|COMMERCE_URL binding + delegation JWT| API
    API --> Rules[Commerce services & guardrails]
    Rules --> DB[(Neon PostgreSQL)]
    Sim[Order simulator] --> DB
```

FastAPI hosts chat and commerce in one service. The stateless MCP adapter (`mcp-server/src/twiggy_mcp/server.py`, deployed via `mcp_entry.py` on Vercel) imports only shared Pydantic contracts and calls commerce over HTTP. Genie performs all ordering actions through the same remote MCP tools that external assistants use. Authentication, conversation state, and chat history live in PostgreSQL. The MCP service has no database code or connection string.

On **Vercel Services** (`vercel.json`), internal bindings form a strict acyclic DAG (`frontend → backend` via `BACKEND_URL`, `mcp → backend` via `COMMERCE_URL`). Because Vercel rejects circular bindings (`backend ↔ mcp`), Genie connects to `/mcp` via `https://${VERCEL_URL}/mcp` on Vercel (or explicit `MCP_URL` locally / in self-hosted deployments).

## Data model

All monetary values are persisted as integer paise (`*_paise`) and converted to whole rupees at the API/MCP wire boundary.

```mermaid
erDiagram
    users ||--o| profiles : has
    users ||--o| addresses : delivers_to
    users ||--o{ mcp_tokens : owns
    users ||--o| carts : owns
    users ||--o{ confirmations : creates
    users ||--o{ orders : places
    users ||--o{ conversations : owns
    restaurants ||--o{ dishes : serves
    restaurants ||--o{ orders : fulfills
    carts ||--o{ cart_items : contains
    dishes ||--o{ cart_items : references
    orders ||--o{ order_items : snapshots
    orders ||--o{ order_events : logs
    conversations ||--o{ messages : stores
```

| Table | Purpose | Key columns / constraints |
|---|---|---|
| `users` | Account root | `id` (UUID PK), `neon_id` (unique nullable; null for eval users), `created_at` |
| `profiles` | Hard dietary & spending rules | `user_id` (PK/FK), `diet`, `allergens` (TEXT[]), `budget_paise > 0`, `version` |
| `addresses` | Delivery coordinates source | `user_id` (PK/FK), `city`, `locality`, `address`, `place_id` |
| `mcp_tokens` | Hashed bearer credentials | `digest` (SHA-256 PK), `id`, `user_id`, `purpose` (`eval`/`personal`/`chat`), `expires_at`, `revoked` |
| `restaurants` | Seeded catalogue | `id` (`R001`..), `city`, `cuisine`, `description` (never returned publicly), `lat`/`lng`, `rating`, `is_open` |
| `dishes` | Seeded menu items | `id` (`D0001`..), `restaurant_id`, `veg_type`, `jain_friendly`, `spice_level`, `allergens`, `price_paise > 0`, `prep_minutes > 0` |
| `carts` & `cart_items` | Versioned single-restaurant basket | `carts.version`, `restaurant_id`, `constraints` (JSONB); `quantity BETWEEN 1 AND 100` |
| `confirmations` | Single-use checkout approvals | `digest` (PK), `version`, `profile_version`, `snapshot` (JSONB), `stage` (`1` or `2`), `expires_at`, `consumed` |
| `orders`, `order_items`, `order_events` | Immutable order snapshots & timeline | `total_paise`, `eta_minutes`, `status`, `next_event_at`, `scale`, line-item price/name snapshots |
| `conversations` & `messages` | Genie multi-turn memory & transcript | `state` (JSONB: lease, `dietary`, `pending`, `suggested`, `suggested_options`, `last_search`, `shown_ids`, `order_id`), `revision` |

## Trust boundaries

- **Next.js ↔ Neon Auth**: Next.js mounts Neon Auth under `/api/auth/*` and `/auth/complete`. For signed-in API calls, `frontend/app/api/[...path]/route.ts` verifies same-origin headers, matches `x-twiggy-user` against the session to prevent stale-tab account mixups, exchanges the session cookie for a Neon JWT server-side, and never stores that JWT in `localStorage`. Guest preview runs in the browser against sanitized `frontend/public/data/catalogue.json` (zero `description` fields).
- **Web JWT vs MCP tokens**: FastAPI verifies Neon JWT signatures (`RS256`/`EdDSA`/`ES256`), expiry, issuer, audience, and subject. MCP tokens (`tw_...`) are stored only as SHA-256 digests (`personal`: 30 days, revocable; `eval`: 24 h; `chat`: 2 min single turn). Only the MCP adapter holding `SERVICE_SECRET` may call `/api/internal/exchange` to mint a 60-second audience-bound delegation JWT; `/api/internal/*` is blocked by the frontend proxy (`404`) and has no public Vercel rewrite.
- **Planner isolation**: The LLM proposes a typed `Plan` object only. It cannot invoke checkout directly, approve orders, modify profiles, or see raw `confirmation_id` values. Retries repeat only planning.
- **Prompt-injection defense**: Raw restaurant descriptions stay in PostgreSQL for auditing and are excluded by allowlisted Pydantic response models on every REST and MCP endpoint.
- **Allergen caveat**: Enforcement uses the supplied dish allergen labels; the dataset contains no kitchen cross-contamination metadata.

## Contracts

| MCP tool | Commerce route | Core behavior |
|---|---|---|
| `search_restaurants` | `GET /api/restaurants` | Open restaurants filtered by city, query, cuisine, rating, diet, allergens, price, spice, and ETA |
| `get_menu` | `GET /api/restaurants/{id}/menu` | Local menu filtered for profile safety |
| `add_to_cart` | `POST /api/cart/items` | Add, set, remove, replace, or explicitly switch restaurant |
| `view_cart` | `GET /api/cart` | Line items, constraints, total, ETA, and version |
| `preview_order` | `POST /api/orders/preview` | Validated snapshot, expiry, and single-use confirmation ID |
| `place_order` | `POST /api/orders` | Atomically creates one order or requests stage-2 confirmation |
| `track_order` | `GET /api/orders/{id}` | Owned order, remaining time, and timeline |
| `cancel_order` | `POST /api/orders/{id}/cancel` | Allowed while `PLACED` or `ACCEPTED` |

Additional REST routes cover cart `PATCH`/`DELETE`, order history (`GET /api/orders`), profile (`GET`/`PATCH /api/profile`), personal MCP tokens (`/api/tokens`), localities (`GET /api/localities`), Places autocomplete (`POST /api/locations/autocomplete`), eval provisioning (`POST /api/eval/token`), and SSE chat (`POST /api/chat`).

### Cart, confirmation, and conversation

- Each user has one versioned cart. Profile and request restrictions intersect (diet can only get stricter: `jain ⊂ veg ⊂ eggetarian ⊂ nonveg`). Explicit price/ETA limits are binding.
- ETA = slowest dish `prep_minutes` + `ceil(haversine_km * 60 / 20)`.
- Totals above the profile default budget **or strictly above ₹2,000** require a second confirmation (`stage=1 → SECOND_CONFIRMATION_REQUIRED → stage=2`). Exactly ₹2,000 passes on the first confirmation when within default budget.
- Checkout locks profile and cart, resolves confirmation by digest, revalidates expiry, versions, availability, prices, diet, allergens, and exact cart snapshot, consumes the ID, writes order snapshots, and clears the cart in one transaction.
- `POST /api/chat` takes a database lease (`busy_until`) to prevent concurrent writes to the same conversation. SSE events include `conversation`, `usage`, `tool_start`, `tool_end`, `suggestion`, `suggestions` (up to 3 diverse options + `has_more`), `cart`, `preview`, `order`, `text_delta`, `reply`, `done`, and `error`. Clients replace provisional `text_delta` output with the canonical `reply` payload.

### Order simulator

```text
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
   └────────┴────→ CANCELLED
```

PostgreSQL stores `next_event_at`. The background worker locks due rows with `SKIP LOCKED` and appends events in order; `track_order` and `cancel_order` also call `advance()` synchronously before returning.

## Trade-offs

| Decision | Benefit | Trade-off |
|---|---|---|
| **Typed `Plan` node instead of free-form LLM tool loop** | LLM never sees `confirmation_id`, never skips preview, and deterministic code handles approvals (`yes`/`no`), pagination (`More`), and diet/allergen intersections reliably across cheap/fast models | Less open-ended conversational freedom for unusual multi-step requests |
| **Shared repo, separate FastAPI + stateless MCP services** | Zero database code/credentials in MCP; matches real external-assistant boundary with clean per-service scaling and Dockerfiles | Slightly more deployment wiring; on Vercel, `backend → mcp` routes via `VERCEL_URL` to avoid a circular binding |
| **Neon Postgres with pooled runtime + direct migrations** | Transaction pooling scales cleanly for serverless/bursty loads while Alembic uses `DATABASE_URL_UNPOOLED` (guarded against overriding `*_test`) | Remote `us-east-2` adds round-trip latency (~150–300 ms/query from India), mitigated by `timeout=20s` in MCP and `prepare_threshold=None` |
| **Next.js cookie-to-JWT proxy for `/api/*`** | Keeps Neon session JWTs off `localStorage`, prevents stale-tab account mixups, avoids CORS, and blocks `/api/internal/*` | `GET /api/orders` etc. traverse one extra server hop (only `/api/eval/*`, `/health`, and `/mcp` hit Python directly on Vercel) |
| **Dataset `is_open` snapshot & integer paise** | Reproducible evals independent of wall-clock time; zero floating-point money rounding bugs | Real restaurant schedules aren’t simulated dynamically |
| **FastAPI lifespan order simulator** | Zero extra queue/worker infrastructure needed in local or container deployments | On serverless Vercel, background loops pause between requests (`GET /api/orders/{id}` and cancel still advance synchronously, whereas `GET /api/orders` list does not yet) |
| **Explicit bearer auth on `/mcp`** | Directly satisfies the automated evaluator contract and works cleanly with MCP Inspector/CLI/SDK | Interactive browser-based OAuth MCP clients (e.g. discovery-based connectors) would require an OAuth authorization server layer |
| **Dual-mode frontend (Live Neon Auth + Local Preview)** | Reviewers can inspect the entire UI immediately without creating an account or configuring API keys | Sandbox logic in `frontend/lib/sandbox.ts` duplicates core filtering rules and must stay aligned with backend services |
