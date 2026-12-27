# Twiggy backend

## Request flow

```mermaid
flowchart LR
    Web[Web client] -->|Session cookies| Next[Next.js]
    Next <-->|Session and token| Auth[Neon Auth]
    Next -->|Signed session JWT| API[FastAPI]
    API --> Genie[LangGraph]
    Genie -->|Plan only| Providers[Groq or NVIDIA NIM]
    Genie -->|Streamable HTTP| MCP[Twiggy MCP]
    Other[External assistant] -->|Bearer| MCP
    MCP -->|Short-lived delegation| API
    API --> Rules[Commerce services]
    Rules --> DB[(PostgreSQL)]
    Sim[Order simulator] --> DB
```

FastAPI hosts chat and commerce in one process. The standalone MCP adapter imports the shared Pydantic contracts and calls commerce over HTTP. Genie performs all shopping actions through MCP. Authentication, conversational state and chat history live in the backend. The MCP container has no database code or connection string.

## Trust boundaries

- Next.js mounts the Neon SDK under `/api/auth/*` and handles the OAuth return at `/auth/complete`. Guest browsing uses local preview. When a signed-in browser requests commerce data, the proxy checks the request origin and compares the expected account ID with the session to prevent stale tabs from acting under a different account. The SDK obtains a JWT for FastAPI. The app never saves that JWT to local storage.
- The web identity comes from a signed Neon token with verified signature, expiry, issuer, audience and subject. Web accounts map to unique subjects. Fresh evaluation accounts have no Neon subject.
- Personal MCP tokens last 30 days and can be revoked. Evaluation tokens last 24 hours. Chat creates a two-minute credential for a single turn. The database stores bearer digests. Only the authenticated adapter may exchange a digest for a short-lived, audience-bound delegation. Commerce checks the underlying credential on each use. See [MCP token handling](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization).
- The model proposes a typed plan. It cannot call checkout directly, approve an order, edit the profile or see confirmation IDs. A provider retry repeats only planning. Direct MCP clients must display previews and collect their own human approvals. Commerce can prove that the required preview and checkout steps happened, but cannot independently observe a human typing into another client.
- Raw restaurant descriptions remain in the seed. Output schemas allowlist fields and exclude descriptions. Menu text has no authority to change profile data or grant approval.
- Allergy checks use the supplied dish labels. The catalogue contains no cross-contamination information.

## Contracts

| MCP tool | Commerce route | Core behavior |
|---|---|---|
| search_restaurants | GET /api/restaurants | Open restaurants by city, query, cuisine, rating, diet, allergens, price, spice and ETA |
| get_menu | GET /api/restaurants/{id}/menu | Local menu, filtered for profile safety |
| add_to_cart | POST /api/cart/items | Add, set, remove, replace or explicitly switch restaurant |
| view_cart | GET /api/cart | Line items, constraints, total, ETA and version |
| preview_order | POST /api/orders/preview | Validated snapshot, expiry and confirmation ID |
| place_order | POST /api/orders | Create one order or request an additional approval |
| track_order | GET /api/orders/{id} | Owned order, remaining time and timeline |
| cancel_order | POST /api/orders/{id}/cancel | Allowed while placed or accepted |

The REST API also exposes cart PATCH and DELETE operations, order history, profiles, token management, localities, autocomplete and SSE chat. See the generated OpenAPI document at `/openapi.json`.

### Cart and confirmation

Each user has one versioned cart. The database stores integer paise. This dataset uses whole rupees, so all wire prices are integers in rupees. Restaurant availability uses the supplied `is_open` snapshot to keep tests independent of clock time. An ETA combines the slowest preparation time with spherical distance divided by 20 km/h, rounded up to the next travel minute.

Profile and request restrictions are intersected. Explicit price and ETA limits are binding. A cart above the profile default or above ₹2,000 requires a further approval. Exactly ₹2,000 is within the high-value threshold. A restaurant change requires an explicit replace operation. Genie asks before switching.

Checkout locks the profile and cart, resolves an owned confirmation by digest, and revalidates time, versions, availability, current prices, diet, allergens and the complete cart snapshot. A new preview supersedes older ones. A second approval consumes the first ID and returns a different ID with the original expiry. On successful placement the same transaction consumes the ID, writes order snapshots and clears the cart. Concurrent retries cannot create a second order.

### Conversation and events

POST `/api/chat` accepts a message and optional conversation ID. A database lease prevents two turns from writing the same conversation at once. Genie reuses the last eight messages and private state. Explicit approval is accepted only as a standalone reply when an action is pending. Edits require another preview. Ambiguous targets prompt one question.

The SSE stream includes `conversation`, `usage`, `tool_start`, `tool_end`, `suggestion`, `cart`, `preview`, `order`, `text_delta`, `reply` and `done` as relevant. Replace provisional deltas with the canonical `reply` payload. On `error`, refresh state before retrying. The stream reports actual tool activity and templated results. It does not stream model reasoning.

### Order simulator

Postgres persists the next due transition. Workers lock due rows with SKIP LOCKED, catch up missed transitions in order, and append events. Tracking and cancellation also advance the state before acting. The simulator runs in FastAPI's lifespan. No additional worker is needed.

```text
PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED
   └────────┴────→ CANCELLED
```
