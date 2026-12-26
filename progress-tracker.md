# Twiggy Genie progress tracker

**Current milestone — Backend working locally.** Phases 2–9 have local verification. The live integration checklist below remains open. The frontend is deferred until the backend review and design references. Deployment is manual.

[Run locally](README.md) · [Service contracts](ARCHITECTURE.md) · [Local evaluation report](evals/baseline-local.json)

| Phase | Deliverable | Status | Evidence or next check |
|---|---|---|---|
| 0 | Requirements and stack | Complete | Next.js, FastAPI, Neon, LangGraph, Groq and NVIDIA NIM |
| 1 | Blueprint | Complete | Approved in chat |
| 2 | Local project setup | Complete | Local Git main, uv.lock, Python 3.11, private configuration |
| 3 | PostgreSQL and seed | Complete | Alembic check passed. Seeded twice, verified 120 restaurants, 6 cities and 3,000 dishes |
| 4 | Authentication and profiles | Local checks passed | Signed test identities and evaluation users. Live Neon and Google login pending |
| 5 | Commerce API | Local checks passed | Search, restrictions, atomic edits and isolated carts. Locality ETA passed. Google Places tested with mocked responses |
| 6 | Guardrails and checkout | Local checks passed | Cross-user, expiry, version, extra approval, duplicate and concurrent placement tests |
| 7 | Order simulator | Local checks passed | Database scheduling, catch-up and cancellation tests |
| 8 | Remote MCP | Local checks passed | Inspector 2.13.0 discovered 8 tools and read the cart. The Python SDK exercised all 8 over HTTP |
| 9 | Genie | Local checks passed | LangGraph, MCP and SSE multi-turn tests. Provider failover mocked. Live models pending |
| 10 | Frontend | Deferred | Wait for backend completion and user reference images |
| 11 | End-to-end evaluations | Local baseline recorded | 34 of 40 supplied tasks passed with the local parser, 0 observed violations. Live model run pending |
| 12 | Documentation and packaging | Partial | README, architecture and two Dockerfiles written. Container builds and public hosting pending |
| 13 | Initial build review | Pending | Audit M1–M6 and update this tracker |
| 14 | Additional features | Backlog | Begin after the initial review |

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

## Remaining integration checks

- [ ] Configure a Neon database branch and apply the migration and seed there. Keep test data isolated.
- [ ] Verify Neon Auth JWTs with real email and Google sessions when the web login flow is available.
- [ ] Verify Google Places with a restricted API key. A mock covered autocomplete, retrieval and caching locally.
- [ ] Set Groq and NVIDIA NIM model names and keys in the ignored environment. Run live evaluations with provider pricing, compare models and record actual fallback usage.
- [ ] Build both images with a running Docker engine. No local Docker socket was available.
- [ ] Confirm public repository timing, manually deploy, and repeat token and Inspector checks over HTTPS.
- [ ] Collect frontend references and complete the Next.js work after backend review.
