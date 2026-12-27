# Twiggy Genie architecture

![Twiggy Genie system architecture](docs/architecture.svg)

Diagram source: [`docs/architecture.dot`](docs/architecture.dot) (see also [`docs/README.md`](docs/README.md)).

## Backend-first boundary

FastAPI owns the commerce REST API and mounts the official Python MCP SDK at `/mcp`. Both interfaces call the same functions in `backend/app/services/commerce.py`. Genie will call the MCP tools; its agent will not have a separate database/cart implementation.

## Data model

PostgreSQL stores Clerk user profiles, restaurants, dishes, one active cart per user, cart items, orders, immutable order-item snapshots, and order confirmations. Catalogue rows retain the dataset IDs. Flexible allergen lists are stored as JSON.

## Identity and per-user access

- Normal application requests use Clerk session tokens, verified by Clerk’s Python backend SDK.
- `/api/eval/token` creates an isolated evaluator profile and returns an app-signed HS256 bearer token using `EVAL_TOKEN_SECRET`.
- REST and MCP resolve identity from the verified token subject. Request bodies cannot choose a user ID.
- The MCP SDK uses a `TokenVerifier`; FastAPI dependencies alone do not protect a mounted MCP app.

## Order safety

Diet and allergen checks run in the commerce service on menu search, cart addition, preview, and placement. A cart is limited to one restaurant. Preview stores the user, cart ID/version, total, expiry, and high-budget acknowledgement state. Placement locks and rechecks that record and cart in one database transaction, verifies the restaurant is open, rechecks item constraints, creates order snapshots, and consumes the confirmation once.

A cart over ₹2,000 first creates a non-placeable preview challenge. A second preview call with the acknowledgement flag is accepted only when a matching unexpired challenge exists for the same user, cart version, and total.

## Prompt injection and ETA

MCP search results omit restaurant descriptions because some dataset descriptions contain prompt injections. Core menu and ordering actions still enforce diet, allergens, restaurant availability, and confirmation rules in code.

ETA is `dish prep_minutes + ceil(straight-line distance / travel speed)`. A profile’s coordinates are used when present. Evaluator profiles that only provide a city use fixed city-center coordinates. The simulation advances order status as elapsed time crosses deterministic thresholds when tracking is requested.

## Trade-offs

- **Shared commerce service for REST and MCP:** one implementation of diet/allergen/ETA/cart/order rules avoids divergence between the web app and external MCP clients; the cost is that both surfaces move together on schema changes.
- **Confirmation ID stored in PostgreSQL:** a stateful row lets `place_order` lock, bind to user/cart version/total, expire after 10 minutes, and consume once. This costs one DB write per preview but makes ordering safe against prompt-only bypasses, replayed IDs, and stale carts.
- **Guardrails in code, not only prompt:** diet/allergen checks and the single-restaurant cart rule are enforced in `commerce.py`; the LLM can choose dishes and ask questions but cannot bypass these rules. The trade-off is less flexibility for unusual requests that conflict with the saved profile.
- **Restaurant descriptions omitted from MCP search:** hides prompt injections in the supplied catalogue from the model, at the cost of not showing marketing descriptions to MCP clients.
- **Deterministic discovery gating:** generic requests (`popular`, `recommend`, `surprise me`, etc.) run in discovery mode where add/preview/order tools are not bound, so the agent shows options and asks. This is slightly less flexible than prompt-only behaviour but prevents accidental auto-ordering and keeps evals stable.
- **Simulator derived on read:** order status is computed from elapsed time when orders are tracked/listed, so no background worker is needed; intermediate statuses are not persisted (cancelled orders are persisted).
- **Evaluator profiles use city-centre ETA:** the required token contract includes city but no street address, so ETA uses fixed city-centre coordinates; optional `address` is accepted and orders without address show `<city> (address not set)`.
- **MCP session state in-process:** the MCP SDK session manager lives in memory, so deployment is single-instance (fine on Railway Free). Horizontal scaling would require a shared session store/Redis.
- **Tracking uses server-sent events (SSE):** `GET /api/orders/{id}/stream` pushes status changes to the UI (live badge + chat status banner) instead of 10s polling. The stream validates ownership, heartbeats while waiting, stops on `DELIVERED`/`CANCELLED`, and the client falls back to a single refresh/reconnect if the connection drops. Simulator thresholds still determine when statuses change; SSE only removes polling delay/requests.
- **Railway Free tier:** backend sleeps after idle minutes to stay within free usage; cold starts are expected and `/api/health` should be warmed before automated runs.
