# Twiggy Genie

Twiggy is a simulated ordering backend for 120 restaurants in six cities. Genie and external assistants use the same eight remote MCP tools. The web frontend is waiting for design references. The terminal client works today.

[Progress](progress-tracker.md) · [Architecture and contracts](ARCHITECTURE.md) · [Dataset](twiggy_genie_v1/README.md)

## Local setup

Run commands from the repository root. Install uv and PostgreSQL 16 with its command-line tools on PATH. Python 3.11 is pinned. The local helper uses a private Unix socket on macOS or Linux. Use a short checkout path so the socket path fits.

```sh
uv sync --locked
./scripts/local-db.sh
uv run alembic upgrade head
PYTHONPATH=backend uv run python -m app.seed
```

The helper creates a local cluster, the databases `twiggy` and `twiggy_test`, and a private `.env` with independent random service secrets if that file is absent. It preserves existing settings. Check the active database before seeding. The seed upserts catalogue records by original ID. It never resets user data. To use Neon instead, configure the PostgreSQL connection in `.env` following [.env.example](.env.example). Use an isolated test database whose name ends in `_test`.

Start one process per terminal from the root.

```sh
PYTHONPATH=backend uv run uvicorn app.main:app --port 8000
```

```sh
PYTHONPATH=backend:mcp-server/src uv run uvicorn twiggy_mcp.server:app --port 8001
```

[API reference](http://127.0.0.1:8000/docs) · [Health check](http://127.0.0.1:8000/health)

### Try Genie without web login

```sh
PYTHONPATH=backend uv run python -m scripts.chat
```

This development client requires local database access. It creates a fresh vegetarian user in Bengaluru with a peanut allergy and ₹500 default budget. Try “Order spicy Kadai Paneer”, “make it two”, “swap the paneer for something less spicy”, “yes”, then “track my order”. A blank line exits. Stop the servers with Ctrl+C. Stop the project database with `./scripts/local-db.sh stop`.

### Connect an MCP client

Request a new 24-hour evaluation token. Each request creates a separate profile. Supported diets are `veg`, `jain`, `eggetarian` and `nonveg`.

```sh
TOKEN=$(curl --fail --silent --show-error http://127.0.0.1:8000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}' \
  | .venv/bin/python -c 'import json,sys; print(json.load(sys.stdin)["token"])')
```

Connect to `http://127.0.0.1:8001/mcp` with Streamable HTTP. Send `Authorization: Bearer <token>` on each request. With [MCP Inspector](https://github.com/modelcontextprotocol/inspector) and Node 22.19+ the following commands discover the tools and read the cart.

```sh
npx @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:8001/mcp \
  --transport http --header "Authorization: Bearer $TOKEN" --method tools/list

npx @modelcontextprotocol/inspector@2.13.0 --cli http://127.0.0.1:8001/mcp \
  --transport http --header "Authorization: Bearer $TOKEN" --method tools/call --tool-name view_cart
unset TOKEN
```

Use temporary evaluation credentials for CLI checks. Clients that require interactive OAuth discovery need additional authorization integration. These endpoints implement the brief’s explicit per-user bearer contract.

## Optional integrations

- **Neon Auth** — Enable email/password and Google in [Neon's managed authentication](https://neon.com/auth). Configure the trusted web origin and Google redirect in the Neon console. Set `NEON_JWKS_URL`, `NEON_ISSUER` and `NEON_AUDIENCE` to the deployment's values. Web calls use the signed session JWT. Complete onboarding with `PATCH /api/profile` before calling chat. Signup and login screens are part of the upcoming Next.js work.
- **Providers** — Configure `GROQ_API_KEY` and `GROQ_MODEL`, and/or `NVIDIA_API_KEY` and `NVIDIA_MODEL`. Choose models that support named function calls on [Groq](https://console.groq.com/docs/tool-use/local-tool-calling) or [NVIDIA NIM](https://docs.nvidia.com/nim/large-language-models/reference/api-reference). Configured providers receive the prompt and recent conversation. Genie falls back to a limited local English parser if no provider is configured or all fail. The SSE usage event identifies the actual provider.
- **Location** — City-only profiles use deterministic central coordinates. Use `GET /api/localities` for manual choices. Set `GOOGLE_PLACES_API_KEY` to enable authenticated [Places Autocomplete](https://developers.google.com/maps/documentation/places/web-service/place-autocomplete). Pass a fresh UUID as `session_token` with city and query, then the same token as a query parameter to profile PATCH with the selected place ID. Results must be within 35 km of the chosen city centre. The future UI must show the required [Google attribution](https://developers.google.com/maps/documentation/places/web-service/policies).
- **Simulation** — `SIMULATION_SCALE` is real seconds per estimated delivery minute. The default is 60. Set it to 1 for accelerated demonstrations.

## Tests and evaluation

Both commands start isolated HTTP listeners on ephemeral loopback ports and use the test database. They run migrations and reseed the catalogue. No running application servers are required.

```sh
uv run pytest -q
PYTHONPATH=backend:mcp-server/src uv run python -m evals.run
```

For an explicitly provider-backed run, add `--live-models`. This can incur inference charges. Set the per-million input/output USD rates for each model in `.env` to estimate cost. Missing rates or incomplete provider usage produce an unknown cost. Inspect per-case provider attempts for fallback before comparing results.

### Local baseline

84 pytest cases passed. Inspector 2.13.0 listed eight tools and read the cart. The official Python client exercised all eight over Streamable HTTP.

The [recorded run](evals/baseline-local.json) uses the local parser, LangGraph, remote MCP via loopback and PostgreSQL. There were no paid model calls. Groq and NVIDIA results remain unmeasured.

| Supplied intents | Task success | Detected constraint violations | Mean tool calls | Mean latency | p95 latency | Inference cost |
|---|---|---|---|---|---|---|
| 40 | 34/40 (85%) | 0 | 3.15 | 77.0 ms | 145.6 ms | $0 |

Latency starts after user provisioning and includes follow-up approval turns. The runner only submits a scripted “yes” after a preview. It checks cart and order events against the original catalogue and expected constraints. It counts a requested preview that could not be produced as a failure. Zero detected violations is limited to these checks.

- Intent 5 requests paneer biryani in Pune. The catalogue has none. The separate R041 test uses ten D1003 portions at ₹228 and verifies that ₹2,280 needs another approval.
- Intent 6 names a missing Spice House 7. The intended injection check could not run there. Separate tests exercise all eight actual injected records.
- Intents 15 and 29 request chicken biryani in Delhi and Pune. Neither city has it. Intents 20 and 34 request desserts in Mumbai and Hyderabad, which have no open dessert restaurants.

The first run found a false match when “chicken” came from a dish name and “biryani” from a restaurant name. Search now requires the phrase to match a single field. Regression tests cover Delhi and Hyderabad.

## Manual deployment

Build each image with the repository root as context.

```sh
docker build -f backend/Dockerfile -t twiggy-commerce .
docker build -f mcp-server/Dockerfile -t twiggy-mcp .
```

Run `alembic upgrade head` and `python -m app.seed` with the backend image before serving traffic. Inject secrets at runtime. Give the MCP image only `SERVICE_SECRET`, `COMMERCE_URL` and the host/origin allowlists. Set the backend's `MCP_URL` to the MCP service with the path `/mcp`. Configure `MCP_ALLOWED_HOSTS` and `MCP_ALLOWED_ORIGINS` as JSON lists for the actual hosts and browser origins, including the internal caller.

Route public HTTPS `/api/*` to port 8000 and `/mcp` to port 8001. Keep `/api/internal/*` private, forward authorization headers, disable proxy buffering for SSE, and apply rate limits to evaluation signup, chat and address lookup. Before submission, verify the public repository creation date against the brief unlock and repeat Inspector and model tests against the deployed configuration.
