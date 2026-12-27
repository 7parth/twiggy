# Twiggy Genie

Twiggy simulates food ordering from 120 restaurants in six Indian cities (3,000 dishes). The Next.js 16 app supports guest preview and signed-in Neon Auth accounts. Genie and external MCP assistants use the same eight remote Streamable HTTP MCP tools with all diet, allergen, budget, and confirmation guardrails enforced in backend code.

[Progress](progress-tracker.md) · [Architecture & data model](ARCHITECTURE.md) · [Dataset](twiggy_genie_v1/README.md) · [GitHub](https://github.com/7parth/twiggy)

## Setup

Run commands from the repository root. Install `uv`, Node 22+, and PostgreSQL 16 (or use Neon Postgres). `.python-version` is pinned to `3.12` to match Vercel’s runtime (`pyproject.toml` supports `>=3.11,<3.14`).

```sh
uv sync --locked
./scripts/local-db.sh
uv run alembic upgrade head
PYTHONPATH=backend uv run python -m app.seed
```

The local helper creates a private Unix-socket cluster with databases `twiggy` and `twiggy_test` and writes a private `.env` with independent random service secrets if absent. To use **Neon Postgres** instead, set `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct, used by Alembic) in `.env`. The seed upserts catalogue rows by original ID and never resets user data.

For local development, run these commands from the repository root. Stop any separate instances first. The launcher starts Next.js on port `3000`, FastAPI on `8000` and MCP on `8001` with automatic reload. Ctrl+C stops all three.

```sh
npm ci --prefix frontend  # first setup or after frontend dependencies change
npm run dev
```

Signed-in Genie needs the MCP server even when sign-in and browsing work. If you prefer separate terminals, start just FastAPI and MCP together with this command.

```sh
uv run python -m scripts.dev
```

Alternatively, start each Python service separately.

```sh
PYTHONPATH=backend uv run uvicorn app.main:app --port 8000
PYTHONPATH=backend:mcp-server/src uv run uvicorn twiggy_mcp.server:app --port 8001
```

For either Python-only option, start the frontend in another terminal.

```sh
cd frontend && npm ci && npm run dev
```

[API reference](http://127.0.0.1:8000/docs) · [Health check](http://127.0.0.1:8000/health)

## Environment configuration

Copy and fill the two checked-in templates (neither real `.env` nor `frontend/.env.local` is committed):

- **[.env.example](.env.example)** — Backend & MCP:
  - `DATABASE_URL`, `DATABASE_URL_UNPOOLED` (optional direct URL for Alembic on Neon)
  - `TEST_DATABASE_URL` (isolated disposable DB ending in `_test`)
  - `SERVICE_SECRET`, `DELEGATION_SECRET` (two independent 32+ char secrets via `openssl rand -hex 32`)
  - `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL` (optional explicit `NEON_ISSUER`, `NEON_AUDIENCE`)
  - `COMMERCE_URL`, `MCP_URL` (local dev defaults; **do not set manually on Vercel**)
  - LLM providers (automatic failover order): `GROQ_API_KEY` + `GROQ_MODEL`, `GOOGLE_API_KEY` + `GOOGLE_MODEL`, `SARVAM_API_KEY` + `SARVAM_MODEL`, `NVIDIA_API_KEY` + `NVIDIA_MODEL`
  - Optional: `GOOGLE_PLACES_API_KEY`, `SIMULATION_SCALE` (default `60` real sec per delivery min), and per-million USD pricing variables for eval cost estimation
- **[frontend/.env.example](frontend/.env.example)** — Next.js:
  - `BACKEND_URL` (local dev default `http://127.0.0.1:8000`; **injected by Vercel service binding in production**)
  - `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET` (from `openssl rand -hex 32`)
  - `NEXT_PUBLIC_MCP_URL` (optional; defaults in the browser to `${window.location.origin}/mcp`)

## Test logins & MCP access

No hardcoded shared password is checked into the repo. Use any of these four paths:

1. **Web sign-up / login (Neon Auth)**: Open `/login`, create an account with any email/password or click **Continue with Google**. New accounts are routed to `/onboarding` to set city, locality, diet, allergens, and default budget.
2. **Guest Local Preview (no login required)**: Leave Neon Auth env vars unset (or skip login) to explore `/`, `/browse`, `/genie`, `/orders`, and `/settings` against the sanitized 120-restaurant / 3,000-dish dataset with the same diet/allergen/₹2,000 guardrails.
3. **Terminal Genie demo (no web login)**:
   ```sh
   PYTHONPATH=backend uv run python -m scripts.chat
   ```
   Creates a fresh vegetarian user in Bengaluru with a peanut allergy and ₹500 budget. Try `"Order spicy Kadai Paneer"`, `"make it two"`, `"swap the paneer for something less spicy"`, `"yes"`, then `"track my order"`.
4. **Automated eval / MCP Bearer token** (`POST /api/eval/token`):
   Each call provisions an isolated user with the requested profile (`diet`: `veg` | `jain` | `eggetarian` | `nonveg`) and returns a 24-hour `tw_` bearer token for `/mcp`:
   ```sh
   TOKEN=$(curl --fail --silent --show-error http://127.0.0.1:8000/api/eval/token \
     -H 'Content-Type: application/json' \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' \
     | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["token"])')

   npx @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:8001/mcp \
     --transport http --header "Authorization: Bearer $TOKEN" --method tools/list

   npx @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:8001/mcp \
     --transport http --header "Authorization: Bearer $TOKEN" --method tools/call --tool-name view_cart
   unset TOKEN
   ```
   Signed-in web users can also mint and revoke 30-day personal `tw_` tokens from `/settings`.

## Feature status

| ID | Requirement | Status | Notes |
|---|---|---|---|
| **M1** | Auth & per-user profile | Done | Neon Auth (email/password + Google), `/onboarding`, `/settings`, isolated carts/orders, `POST /api/eval/token` |
| **M2** | Commerce API & simulator | Done | City, cuisine, veg/diet, allergen, price, rating, spice, haversine ETA, closed-restaurant blocking, `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` / `CANCELLED` |
| **M3** | Remote MCP server (`/mcp`) | Done | Streamable HTTP, Bearer auth, exact 8 typed tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), single-use `confirmation_id` |
| **M4** | Genie web agent | Done | Multi-turn edits, `"More"` pagination across distinct kitchens, clarifying questions, mandatory preview + explicit `"yes"` before placing |
| **M5** | Guardrails in code | Done | Allergen intersection, `jain ⊂ veg ⊂ eggetarian ⊂ nonveg`, closed-kitchen lock, ₹2,000 + default-budget second confirmation, allowlisted schemas excluding injected descriptions |
| **M6** | Evals script & baseline | Done (local) | Reproducible 40-intent runner (`evals/run.py`); local-parser baseline recorded below (`--live-models` ready for Groq/Google/Sarvam) |
| **G1** | Streaming + tool-call trace | Done | SSE events + collapsible MCP tool trace + inline suggestion/preview/order cards |
| **G2** | Preference memory from past orders | Not built | Backlog |
| **G3** | Live tracking pushed into chat | Partial | Order status advances & polls every 5s in cart/orders + `"track my order"` in chat |
| **Bonus** | Voice, Hinglish, group orders, time/weather | Not built | Backlog (Sarvam key already wired in planner for future Hinglish/voice work) |

## LLM Providers

Failover order in [planner.py](backend/app/agent/planner.py):

1. **Groq** (`qwen/qwen3.8-27b`) — Bearer auth
2. **Google Gemini** (`gemini-2.5-flash`) — OpenAI-compat endpoint, Bearer auth
3. **Sarvam AI** (`sarvam-105b`) — `/v2/chat/completions`, `api-subscription-key` header
4. **NVIDIA NIM** (optional, when key + model configured) — Bearer auth
5. **Local rules** (`offline()`) — deterministic fallback when no provider is configured or all fail

All 3 configured providers (`groq`, `google`, `sarvam`) were live-verified with named `plan` tool calls. The model proposes typed plans only — it cannot skip preview/confirmation, edit profiles, or inspect raw `confirmation_id` values.

## Tests and evaluation

Both commands run against isolated loopback servers and `TEST_DATABASE_URL` (must end in `_test`):

```sh
uv run pytest -q
PYTHONPATH=backend:mcp-server/src uv run python -m evals.run
```

Add `--live-models` to `evals.run` to measure provider-backed inference (incurs provider API usage; configure `*_INPUT_USD_PER_MILLION` and `*_OUTPUT_USD_PER_MILLION` for cost estimation).

### Recorded local baseline

87 pytest cases passed locally; Inspector `2.13.0` listed 8 tools and read the cart; the Python SDK exercised all 8 over Streamable HTTP (and end-to-end against Neon Postgres).

| Supplied intents | Task success | Detected constraint violations | Mean tool calls | Mean latency | p95 latency | Inference cost |
|---|---|---|---|---|---|---|
| 40 | 34/40 (85%) | 0 | 3.15 | 77.0 ms | 145.6 ms | $0 (local parser) |

See [evals/baseline-local.json](evals/baseline-local.json). Live multi-model eval numbers (`--live-models`) have not yet been recorded. Unsuccessful cases in the dataset baseline are all missing catalogue matches: intent 5 (paneer biryani in Pune), intent 6 (missing Spice House 7 — separate tests cover all 8 actual injected records), intents 15 & 29 (chicken biryani in Delhi/Pune), and intents 20 & 34 (desserts in Mumbai/Hyderabad).

## Deployment (Vercel Services & Docker)

### Vercel Services ([vercel.json](vercel.json))
Three services share one domain with an acyclic binding graph (`frontend → backend` via `BACKEND_URL`, `mcp → backend` via `COMMERCE_URL`; `backend` calls `https://${VERCEL_URL}/mcp` to avoid a circular binding):
- `/mcp`, `/mcp/(.*)` → `mcp` (`mcp_entry:app`)
- `/api/eval/(.*)`, `/health` → `backend` (`backend.app.main:app`)
- `/(.*)` (including `/api/auth/*` and `/api/[...path]` proxy) → `frontend` (Next.js)
- `/api/internal/*` stays private (frontend proxy returns `404`, no public rewrite targets it).

Set shared secrets (`DATABASE_URL`, `SERVICE_SECRET`, `DELEGATION_SECRET`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_COOKIE_SECRET`, `GROQ_API_KEY`, `GROQ_MODEL`, `GOOGLE_API_KEY`, `GOOGLE_MODEL`, `SARVAM_API_KEY`, `SARVAM_MODEL`, optional `GOOGLE_PLACES_API_KEY`, `MCP_ALLOWED_HOSTS`, `VERCEL_AUTOMATION_BYPASS_SECRET`) in Vercel Project Environment Variables. Leave `BACKEND_URL`, `COMMERCE_URL`, and `MCP_URL` unset.

### Docker (manual)
```sh
docker build -f backend/Dockerfile -t twiggy-commerce .
docker build -f mcp-server/Dockerfile -t twiggy-mcp .
```
Run `alembic upgrade head` and `python -m app.seed` against the target database before serving traffic.

## AI usage log

- **Coding assistants**: Used Google Antigravity (Gemini) and Codex/Claude-style workflows to scaffold the FastAPI commerce backend, MCP adapter, LangGraph planner, Next.js 16 frontend, Neon Postgres/Auth wiring, `vercel.json` multi-service config, and docs/tests.
- **Visual asset generation**: Generated 12 studio food images (`frontend/public/assets/*.jpg`) using Nano Banana (`image-generator`) matched to the blush-peach / warm-ivory inspiration palette.
- **Runtime LLMs**: Wired Groq (`qwen/qwen3.8-27b`), Google Gemini (`gemini-2.5-flash`), and Sarvam AI (`sarvam-105b`) strictly for typed intent planning inside Genie (`backend/app/agent/planner.py`).
- **Key fixes driven by tests & live usage**:
  1. First local eval scored 33/40 because `"chicken biryani"` matched `"chicken"` in a dish + `"biryani"` in a restaurant name → tightened search to require the phrase inside a single field (34/40).
  2. Remote Neon `place_order` timed out at `httpx`'s 5s default → bumped MCP adapter timeout to `20.0s` and wired `DATABASE_URL_UNPOOLED` for Alembic + `prepare_threshold=None` for PgBouncer.
  3. Live Genie testing showed `"Find me best veg options under 500 rs"` → `"More"` repeated the same dish because Groq put `"veg"` into `query` and search didn't track `shown_ids` → added `clean_query()`, `last_search`/`shown_ids` pagination, up to 3 diverse options, and deterministic `"add #1"`–`"#3"` / `"add that"` handling.
  4. Vercel build/deploy required pinning `.python-version` to `3.12` (for `vercel-runtime==0.29.0`) and breaking the `backend ↔ mcp` circular service binding via `VERCEL_URL`.
  5. Local preview sandbox matched `/my order/` before `preview` → reordered intent checks (`preview → cancel → track`).
- **Before submitting**: Always verify the deployed link in an incognito window, confirm GitHub visibility is Public (created `2026-12-26`, after brief unlock), and double-check zero secrets exist in Git history.
