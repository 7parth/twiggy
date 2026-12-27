# Twiggy Genie progress tracker

**Current milestone — Signed-in Genie is ready for manual review.** Neon Postgres is seeded and managed Auth is enabled. Email sign-in, onboarding and a signed-in MCP cart lookup worked in the previous browser run. The latest backend run passed 87 tests. The local evaluation baseline remains 34/40 with zero observed constraint violations.

**Next up** — Complete Google sign-in, run the live-model evaluation and review M1–M6 before manual deployment. Future tests and builds are owner-run unless explicitly requested.

## Latest changes

- Added a root `npm run dev` command to start Next.js, FastAPI and MCP together. The local MCP server was missing on port 8001 when signed-in Genie reported an ordering service error. Restarted it for the current session.
- Updated guest Genie to show up to three dishes and skip previously shown IDs on “More”. Both modes retain the search filters and quantity when paging. Only the newest reply has active recommendation buttons.
- Manual review pending for the new launcher, peanut-free dosa search and “More” after a vegetarian search under ₹500. No tests or builds were run for these changes.
- Connected Next.js and FastAPI to Neon Auth. Guest carts and signed-in accounts keep separate state.
- Added Gemini and Sarvam to the provider fallback sequence alongside Groq and NVIDIA NIM.
- Smoothed homepage transitions and adjusted desktop and mobile image placement.
- Updated guest chat handling for previews, tracking and cancellation.
- Fixed the interrupted greeting when MCP is offline. Start both local backend services with `uv run python -m scripts.dev`.

[Run locally](README.md) · [Service contracts](ARCHITECTURE.md) · [Local evaluation report](evals/baseline-local.json)

| Phase | Deliverable | Status | Evidence or next check |
|---|---|---|---|
| 0 | Requirements and stack | Complete | Next.js 16, FastAPI, Neon Postgres, LangGraph, MCP; LLM keys in `.env`: Google, Groq, Sarvam |
| 1 | Blueprint | Complete | Approved in chat |
| 2 | Local project setup | Complete | Git pushed to `github.com/7parth/twiggy`, `uv.lock`, `requirements.txt`, Python 3.11 |
| 3 | PostgreSQL and seed | Complete | Local PG16 and Neon `production` migrated (`0bacef77b8e3`) and seeded (120 restaurants, 6 cities, 3,000 dishes) |
| 4 | Authentication and profiles | Neon Auth enabled | Verified live email login, JWT validation, onboarding, session restoration and sign-out. Google redirects to the consent screen. Personal consent and callback remain untested. |
| 5 | Commerce API | Verified on Neon | Search, restrictions, atomic edits, isolated carts, locality ETA. Google Places mocked |
| 6 | Guardrails and checkout | Verified on Neon | Cross-user, expiry, version, extra approval, duplicate and concurrent placement tests |
| 7 | Order simulator | Verified on Neon | Database scheduling, catch-up and cancellation tests |
| 8 | Remote MCP | Verified on Neon | Inspector 2.13.0 + Python SDK exercised all 8 tools over HTTP; `httpx` timeout raised to `20s` for remote Neon |
| 9 | Genie | All 3 live LLMs wired | LangGraph, MCP, SSE, and 4-provider failover (`groq → google → sarvam → nvidia → local_rules`). Groq `qwen/qwen3.8-27b`, Google `gemini-2.5-flash`, and Sarvam `sarvam-105b` live-verified with tool calling |
| 10 | Frontend | Built locally | Next.js 16 with a scroll story, 12 studio images, guest preview and managed sign-in. Type checks, lint, production build and HTTP smoke tests passed. Reviewed transitions on desktop, tablet and mobile. |
| 11 | End-to-end evaluations | Local baseline recorded | 34 of 40 supplied tasks passed with the local parser, 0 observed violations. Live model run pending |
| 12 | Documentation and packaging | Partial | README, architecture, two Dockerfiles, and `requirements.txt` written. Container builds and public hosting pending |
| 13 | Initial build review | Ready for manual review | Review M1–M6, record live evaluation results and confirm the deployment checklist |
| 14 | Additional features | Backlog | Begin after the initial review (Sarvam key available for Hinglish/voice) |

## After the initial build

- [ ] Preference memory
- [ ] Live tracking pushed into chat
- [ ] Hinglish
- [ ] Voice input and output
- [ ] Shared group orders
- [ ] Time-based recommendations
- [ ] Weather-based recommendations

## Verification log

- Initial inspection found the original dataset, local PostgreSQL 16, Python 3.11 and uv. No cloud credentials were present in the project environment.
- 18 PostgreSQL tests passed through phase 7. Concurrent checkout produced one success and one rejection. D1003 × 10 at R041 required a second approval for ₹2,280.
- The first local run passed 33 of 40. Chicken in a restaurant named Biryani Express was matching “chicken biryani”. Requiring the phrase to match one field fixed this. Delhi now reports unavailability, Hyderabad returns the requested dish.
- Added independent coverage for all eight injected descriptions, nine closed restaurants, all seven allergen labels, dietary combinations and high-value boundaries.
- 84 pytest cases passed after restarting the private PostgreSQL 16 cluster. Alembic reported no schema drift. Ruff checks passed.
- Inspector found all eight tools over authenticated Streamable HTTP. The Python SDK also performed checkout, tracking and cancellation.
- The terminal demo returned a Mysore Masala Dosa (Regular) for ₹272 with a 20-minute ETA. The simulated order was placed only after a separate yes.
- Local evaluation ran all 40 supplied intents. The six unsuccessful cases are 5, 6, 15, 20, 29 and 34. See the README for missing catalogue matches. Mean 3.15 tool calls, mean 77.0 ms, p95 145.6 ms, $0 model spend. These are local parser measurements only.
- Exported `requirements.txt` from `uv.lock` (`--no-dev --no-hashes --no-emit-project`).
- Built Next.js 16 frontend in `frontend/` (`Ember & Bun` cinematic scroll + Foochi palette, 12 generated studio food photographs, sanitized `catalogue.json` with zero `description` fields, unbuffered `/api/*` proxy blocking `/api/internal/*`). `npx tsc --noEmit` (0 errors), `npm run lint` (0 errors), `npm run build` passed, and all 7 routes + 12 assets returned HTTP 200.
- Provisioned and linked Neon project `openindia-ai` (`shiny-brook-40831895`, branch `production`) via `neon init` + `neon deploy`. Wired `DATABASE_URL_UNPOOLED` into `backend/migrations/env.py` (guarded so `*_test` overrides never touch production) and disabled prepared statements on `-pooler.` hosts in `backend/app/db.py`. Migrated (`0bacef77b8e3`) and seeded (120 restaurants, 3,000 dishes, 6 cities).
- Raised MCP adapter `httpx` timeout from `5s` default to `20.0s` after remote Neon `place_order` timed out. Re-ran end-to-end verification (Next.js proxy → FastAPI → all 8 MCP tools → Neon Postgres): all checks passed and `ruff check` passed.
- Committed and pushed 116 files to `https://github.com/7parth/twiggy.git` (`main`, commit `00c2d32`) with secret scan verifying no `.env`/`.neon` or real credentials staged.
- Wired all 3 LLM keys in `.env` into `backend/app/config.py`, `backend/app/agent/planner.py`, `evals/run.py`, `backend/tests/conftest.py`, `backend/tests/test_planner.py`, and `.env.example`, and added `GROQ_MODEL=qwen/qwen3.8-27b`, `GOOGLE_MODEL=gemini-2.5-flash`, `SARVAM_MODEL=sarvam-105b` to `.env`. Verified mocked 4-provider failover (`groq → google → sarvam → nvidia`, including Sarvam's `api-subscription-key` header) and live `plan()` tool calls on all 3 providers (`groq`: 915/90 tokens, `google`: 592/60 tokens, `sarvam`: 666/52 tokens). `ruff check` passed. Note: `pytest` fixture setup requires the local `twiggy_test` PostgreSQL socket (`./scripts/local-db.sh`).

- Removed the second scroll animation loop and per-frame React renders. Scene jumps now crossfade directly to the selected photo. Adjusted the crop for text contrast and added enter and exit transitions to menus, filters, drawers, dialogs and notifications.
- Checked direct jumps, reverse scrolling, reduced motion, chat scrolling and sandbox checkout in the browser. Verified the final desktop and mobile story layouts visually. Simulated wheel input at 30, 60, 120 and 144 Hz with the installed Lenis animation code. Motion settled within 567 ms in each run. Lint reported nine existing image warnings and no errors.

- Enabled managed Neon Auth on the linked `production` branch. The Next.js SDK now handles email and Google sign-in. FastAPI derives the expected token issuer and audience from the branch URL. Secrets stay in ignored environment files.
- Tested with an expiring Neon Auth branch and local `twiggy_test`. Chromium passed sign-up, onboarding, profile reload, sign-out, wrong-password feedback, returning login, protected redirects, account mismatch and cross-origin rejection. The main app returned a Google redirect to `accounts.google.com`. All 85 backend tests and the Next.js production build passed.

- Fixed the signed-in Genie interruption caused by an offline MCP service. Greetings and clarification turns can complete without MCP. A failed handshake now reports that no changes were made, while interrupted tool calls still require checking the cart and orders. Use `uv run python -m scripts.dev` to run both local services.
- All 87 backend tests passed, including MCP outage recovery and invalidation of old approvals after a greeting. The Next.js build, type check and Genie page lint passed. In Chromium with an isolated Neon account, local planner and real HTTP MCP service, “Hello” received a greeting and “Show my cart” displayed a successful `view_cart` trace in the same chat.

## Remaining integration checks

- [x] Configure a Neon database branch and apply the migration and seed there.
- [ ] Keep test data isolated on a separate Neon branch or local `twiggy_test` database, and delete the 1 leftover eval user row on `production` if desired.
- [x] Verify email/password sessions and signed Neon JWTs through Next.js and FastAPI.
- [ ] Complete Google consent and callback with a real account. Before public launch, add the deployed origin, custom Google credentials, SMTP and email verification.
- [ ] Verify Google Places with a restricted API key. A mock covered autocomplete, retrieval and caching locally.
- [x] Wire `GOOGLE_API_KEY` (Gemini), `GROQ_API_KEY`, and `SARVAM_API_KEY` into `config.py` / `planner.py` with model names and live tool-call smoke verification.
- [ ] Run `evals.run --live-models` (with `./scripts/local-db.sh` running for `twiggy_test` + optional per-million USD rate env vars) and record results in README.
- [x] Review the scroll story in browser screenshots at 1280×800, 1366×768, 1024×768, 390×844 and 375×667.
- [ ] Build both Docker images with a running Docker engine. No local Docker socket was available.
- [ ] Confirm GitHub repository visibility is Public and its creation date is after the brief unlock, deploy manually, and repeat token and Inspector checks over HTTPS.
