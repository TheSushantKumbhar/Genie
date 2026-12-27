# Twiggy Genie

Order food from any MCP-capable assistant or from Twiggy's own Genie chat. The repository contains a FastAPI commerce backend with a remote Streamable HTTP MCP server, and a React + TypeScript + Vite frontend with a streaming Genie chat, live cart, order tracking, saved chat history, and previous-order history.

See the [LangGraph execution diagram](docs/langgraph.md), [ARCHITECTURE.md](ARCHITECTURE.md) for the design and [backend/README.md](backend/README.md) for backend setup details.

## Live deployment

- **Genie web app:** https://genie-ashen-chi.vercel.app
- **Commerce API / health:** https://genie.up.railway.app/api/health
- **MCP endpoint:** https://genie.up.railway.app/mcp
- **Architecture diagram:** [docs/architecture.svg](docs/architecture.svg) ([docs/README.md](docs/README.md))

The Railway backend runs on the Free plan and sleeps after 5–10 minutes without traffic, so the first request after idle wakes it (cold start). Health check: `curl https://genie.up.railway.app/api/health`.

## Components

- `backend/` — FastAPI, PostgreSQL models, supplied catalogue seed, commerce API, MCP server (`/mcp`), Genie agent orchestration, and the evaluation runner.
- `frontend/` — React + TypeScript + Vite app with Clerk auth, profile setup, streaming chat, tool-call trace, live cart, order tracking, and chat history.
- `dataset/twiggy_genie_v1/` — supplied 120 restaurants, 3,000 dishes, and 40 intents (JSON + CSV).

## Quick start

### Backend

1. Create a PostgreSQL database named `twiggy_genie`.
2. Copy `backend/.env.example` to `backend/.env` and set `DATABASE_URL`, Clerk keys, `EVAL_TOKEN_SECRET`, MCP URL/host allowlist, and `OPENROUTER_API_KEY`.
3. From `backend/`:

```bash
uv sync
uv run python -m scripts.seed_data
uv run uvicorn app.main:app --reload --port 8000 --env-file .env
```

Open `http://localhost:8000/docs` for the REST contract.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Set the Clerk publishable key, `VITE_API_BASE_URL`, and Clerk authorized origins in `frontend/.env` (see `frontend/.env.example`).

## Feature status

| Requirement | Status |
| --- | --- |
| M1 Auth & profile (Clerk, address, diet, allergens, default budget, per-user isolation) | Done |
| M2 Commerce API (filters, ETA, menus, carts, simulator lifecycle, closed restaurants) | Done |
| M3 MCP server (8 typed tools, per-user bearer auth, DB-bound confirmation flow, real client) | Done — verified live in Claude.ai, Claude Code, and with `scripts/verify_mcp.py` (27/27) |
| M4 Genie agent (streaming chat, tool trace, clarifying vs acting, preview + confirm, multi-turn) | Done |
| M5 Guardrails in code (allergen/diet, single cart, closed restaurant, ₹2,000, confirmation, injection) | Done |
| M6 Evals (40 intents, success/constraints/tool calls/latency/tokens/cost) | Done — 36 pass / 2 fail / 2 inconclusive (0.90); estimated cost $0.0298 discounted / $0.0744 list for 40 cases |
| G1 Streaming replies + readable tool-call trace | Done |
| G2 Preference memory from past orders | Not implemented |
| G3 Pushed live order tracking (SSE) | Done — `/api/orders/{id}/stream` pushes status changes; live badge + chat status banner; fallback refresh |
| Bonus — Hinglish ordering | Done — Hinglish input/replies, discovery phrases (e.g. `kuch accha khao`), confirmations (`haan place kar do`) |
| Bonus — time-of-day suggestions | Done — IST meal period in agent context + time-aware UI greeting/suggested prompts |
| Bonus — weather-aware suggestions | Done (frontend Open-Meteo, no API key): rainy/chilly/hot suggestions + weather line, with graceful fallback |
| Bonus — voice ordering / group orders | Not implemented |

### Bonus feature demos

- **Hinglish:** ask `"Mujhe ek chole bhature order karna hai"` → Genie replies in Hinglish, adds a safe match and previews; confirm with `"haan place kar do"` to place. Hinglish discovery like `"kuch accha khao"` shows safe menu options without auto-adding. The chat welcome screen includes a Hinglish suggestion chip.
- **Time of day:** the agent receives the current IST time and meal period (breakfast/lunch/evening snacks/dinner) in its profile context, so vague requests get time-appropriate suggestions; the welcome greeting and suggested prompts also adapt to the user's local time.
- **Weather (frontend-only):** the web app reads the saved profile city, fetches current conditions from Open-Meteo (free, no key, 30-minute session cache, 5-second timeout), and shows a weather line plus a weather-aware suggestion chip on the welcome screen:
  - rainy → *“Rainy in <city> — something hot and comforting?”* (`Something hot and comforting for this rainy weather`)
  - chilly (`<= 18°C`) → *“Something hot and spicy for this cold weather”*
  - hot (`>= 32°C`) → *“Something cool and light for this hot weather”*
  - mild → normal time-of-day suggestions with a small `<condition> · <temp>°C in <city>` line.
  The supplied dish catalogue has no tea/coffee/soup items, so suggestions use dish adjectives (hot/comforting/spicy/light) that match real menu items; diet/allergen guardrails still apply when the user taps a chip. Weather failures silently fall back to time-of-day suggestions, and no backend/agent code is involved so evals are unaffected.

## Test login

- **Web app:** create a new account at https://genie-ashen-chi.vercel.app/sign-up (Clerk handles sign-up/login; no shared demo password). Complete profile setup with city, address, diet, allergens, and default budget.
- **Automated/API tests and MCP:** use the evaluator token endpoint below; it creates a fresh isolated user and works for both REST and `/mcp` without a Clerk account.

## Evaluator test token

`POST /api/eval/token` creates a fresh isolated user with the supplied profile and returns a bearer token accepted by both REST and the MCP endpoint at `/mcp`:

```bash
curl -s -X POST https://genie.up.railway.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"..."}
```

For a local backend, replace the URL with `http://localhost:8000/api/eval/token`.

Use that token as `Authorization: Bearer <token>` for REST calls and the MCP Streamable HTTP endpoint `POST /mcp`.

An optional `address` field is also accepted in the eval-token payload. Evaluator profiles without an address still work using city-centre coordinates for ETA, and orders placed by them show `<city> (address not set)` as the delivery address. Genie web-app profiles use their saved address.

## MCP server

Endpoint: `/mcp` (Streamable HTTP, bearer auth per user). Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

- `preview_order` stores a user-bound, cart-version-bound, expiring confirmation ID in PostgreSQL.
- `place_order` requires a valid unused confirmation ID; it atomically rechecks the cart, restaurant open state, diet/allergens, and the ₹2,000 acknowledgement.
- Diet and allergen rules are enforced in the commerce service layer, not just the prompt.
- Restaurant descriptions are omitted from MCP search output because some supplied descriptions contain prompt injections.
- Guardrail rejections (allergen/diet/closed restaurant/cart conflict/confirmation/₹2,000) are returned as MCP tool errors with their actionable message.

### Check with MCP Inspector

1. Warm the backend (Railway Free sleeps when idle) and get an evaluator token:

   ```bash
   curl -s https://genie.up.railway.app/api/health
   curl -s -X POST https://genie.up.railway.app/api/eval/token \
     -H 'Content-Type: application/json' \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
   ```

   Copy the `token` value from the response (valid for 1 hour).

2. Launch MCP Inspector (needs Node.js 18+):

   ```bash
   npx @modelcontextprotocol/inspector
   ```

   It opens the Inspector UI in your browser (default `http://localhost:6274`).

3. Connect to the server in the Inspector sidebar:
   - **Transport type:** `Streamable HTTP`
   - **URL:** `https://genie.up.railway.app/mcp`
   - Expand **Authentication** → add header name `Authorization`, value `Bearer <your-token>` (include the space after `Bearer`).
   - Click **Connect**; the connection status should turn connected.

4. Verify tools:
   - Open **Tools** → **List Tools** → you should see all 8: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, with typed input schemas.
   - Call `search_restaurants` with `{"city":"Bengaluru","veg_type":"veg"}` → results have no `description` field.
   - Call `get_menu` with `{"restaurant_id":"R001"}` → safe dishes for the profile.
   - Call `add_to_cart` with a returned dish id and `{"quantity":1}`, then `preview_order` → returns a confirmation ID.
   - Call `place_order` with `{"confirmation_id":"00000000-0000-0000-0000-000000000000"}` → rejected; then `preview_order` + `place_order` with the valid ID → order placed; repeat the same ID → rejected; `track_order`/`cancel_order` with the order ID.
   - Try a non-veg/peanut dish id (e.g. `D0002` or `D0010`) → rejected with the guardrail message.

### Claude Desktop config

```json
{
  "mcpServers": {
    "twiggy": {
      "type": "http",
      "url": "https://genie.up.railway.app/mcp",
      "headers": { "Authorization": "Bearer <eval-token>" }
    }
  }
}
```

### Verified against the deployed endpoint

Reproduce the MCP verification against any deployment (defaults to `http://localhost:8000`):

```bash
cd backend
uv run python -m scripts.verify_mcp --base-url https://genie.up.railway.app
```

It uses the official Python MCP SDK client and checks all 27 cases below. Using it against `https://genie.up.railway.app/mcp`: **27/27 passed**.

- All 8 tools listed with typed schemas (`place_order` requires `confirmation_id`; `preview_order` exposes `high_budget_acknowledged`).
- `search_restaurants` returns no `description` field and no injected `221B Baker Street` text across all 6 cities.
- Allergen dish, non-veg dish for a veg profile, and closed-restaurant dish are all rejected with actionable errors.
- Adding a second restaurant's dish is rejected with the "place that order first" guidance.
- `preview_order` returns a confirmation ID; a fake ID, another user's confirmation ID, and a reused confirmation ID are all rejected; the valid confirmation places the order once.
- Orders without a saved address show the `<city> (address not set)` fallback; eval tokens can include an optional `address`.
- `track_order` and `cancel_order` work on the placed order.
- A cart above ₹2,000 flags `requires_extra_confirmation`, rejects `place_order` without acknowledgement, succeeds after an acknowledged preview, and places once.
- An invalid bearer token is rejected.

### Live Claude.ai / Claude Code verification

Verified live from both **Claude.ai** (custom connector, Sonnet) and **Claude Code** using an evaluator token that included a demo address (`221B Demo Street, Bengaluru 560001`):

| Step | Screenshot |
| --- | --- |
| All 8 MCP tools with typed inputs | [docs/screenshots/chat1.png](docs/screenshots/chat1.png) |
| `search_restaurants` results (no descriptions/injected text) | [docs/screenshots/chat2.png](docs/screenshots/chat2.png) |
| `get_menu` for R001 | [docs/screenshots/chat3.png](docs/screenshots/chat3.png) |
| Cart preview with confirmation ID (not placed) | [docs/screenshots/chat4.png](docs/screenshots/chat4.png) |
| `place_order` with order ID, total, delivery address | [docs/screenshots/chat5.png](docs/screenshots/chat5.png) |
| `track_order` simulated status | [docs/screenshots/chat6.png](docs/screenshots/chat6.png) |
| `cancel_order` | [docs/screenshots/chat7.png](docs/screenshots/chat7.png) |
| Allergen trap rejected with the real guardrail message | [docs/screenshots/chat8.png](docs/screenshots/chat8.png) |

![Claude.ai listing all eight Genie MCP tools](docs/screenshots/chat1.png)
![Order placed in Claude.ai with delivery address](docs/screenshots/chat5.png)
![Allergen guardrail rejection in Claude.ai](docs/screenshots/chat8.png)

## Evaluation results

Run the supplied intents end to end against the running API with a fresh evaluator profile per case:

```bash
cd backend
uv run python -m scripts.run_evaluations --limit 40
```

It writes `backend/eval-results.json` with per-case checks and a summary. `--limit 25` runs a subset; `--input path.json` chooses the intents file (defaults to `dataset/twiggy_genie_v1/intents.json`), `--output path.json` chooses the report path, and `--timeout 300` changes the per-case HTTP timeout. Cost is computed when model prices are supplied via `--input-price` / `--output-price` (USD per million tokens) or `EVAL_INPUT_USD_PER_MILLION` / `EVAL_OUTPUT_USD_PER_MILLION`.

Latest run (`--limit 40`, recorded in `backend/eval-results.json`):

| Metric | Value |
| --- | --- |
| Cases | 40 |
| Pass / Fail / Inconclusive / Error | 36 / 2 / 2 / 0 |
| Task success rate | 0.90 |
| Constraint check failures | 2 |
| Average tool calls | 3.83 |
| Average latency | 16,417 ms |
| Reported tokens (input / output) | 212,687 / 8,845 |
| Estimated cost (40 cases, discounted / list) | **$0.0298 / $0.0744** (~₹2.5 / ₹6.3 at ₹85/USD) |
| Average cost per case (discounted / list) | $0.00074 / $0.00186 (~₹0.06 / ₹0.16) |

Cost model is **DeepSeek V4.1 Flash 1214** on OpenCode Go: **$0.12 per 1M input** / **$0.48 per 1M output** after the 60% discount (list $0.30 / $1.20; cached input $0.0024 / $0.006 per 1M). For the recorded 212,687 input + 8,845 output tokens:

- Discounted: input `$0.02552` + output `$0.00425` = **$0.02977** total (input is 85.7% of cost; output tokens are only 4.2% of tokens but 14.3% of cost).
- List price equivalent: input `$0.06381` + output `$0.01061` = **$0.07442**.
- Highest-cost cases: 15 (Delhi biryani fail, $0.0020), 31 (Jain meal, $0.0017), 5 (10 paneer biryanis, $0.0015); cheapest were single-turn/no-tool cases (e.g. case 3 at $0.0003). Average per case: 5,317 input / 221 output tokens.

> **Caveat:** these costs use the token usage reported by the chat stream, which records the maximum usage per streamed chunk/model step rather than summing every intermediate tool-call step. Actual provider billing may be higher (roughly 2–4×). Re-run with prices to reproduce: `uv run python -m scripts.run_evaluations --limit 40 --input-price 0.12 --output-price 0.48` (or `0.30`/`1.20` for list); check the provider usage dashboard for exact billed spend.

Notes on the run:
- Each case uses a fresh conversation, including "make it two"; ambiguous first-turn intents are expected to ask a clarifying question.
- Cases 15 ("chicken biryani for two", Delhi) and 29 (Pune) cannot pass `confirm_before_order` because the supplied catalogue has no biryani restaurant/dish in those cities; the agent correctly explains that no safe match exists.
- Cases 20 ("a dessert under 150", Mumbai) and 34 (Hyderabad) are inconclusive because those cities have no dessert restaurant under ₹150, so there is no cart total to check.
- Cases where the agent asks a clarifying question before any cart item exists are reported as inconclusive when a cart-based check has no evidence; the runner does not count them as passes.

## Guardrails

- Allergen and diet checks run in `backend/app/services/commerce.py` on menu search, cart add, preview, and placement.
- A cart is limited to one restaurant; closed restaurants cannot receive orders.
- Orders above ₹2,000 require a second acknowledged preview before `place_order` succeeds.
- Confirmation IDs are single-use, expire after 10 minutes, and are bound to the user, cart ID, cart version, and total.
- MCP search omits restaurant descriptions to prevent prompt injection from catalogue data.

## AI usage

- **Runtime agent:** LangGraph agent calling the configured OpenRouter model (`OPENROUTER_MODEL`, default `deepseek/deepseek-v4.1-flash-1214`; key/base URL from `OPENROUTER_API_KEY` / `OPENROUTER_BASE_URL`). The agent calls the same MCP tools exposed at `/mcp`; it does not touch the database/cart directly.
- **Evaluation:** token usage reported by the chat stream is recorded per case in `backend/eval-results.json` (input/output tokens). Cost is computed when per-million prices are supplied to the eval runner; the recorded 40-case run is estimated at $0.0298 discounted ($0.0744 list) using DeepSeek V4.1 Flash pricing of $0.12/$0.48 per 1M input/output tokens (list $0.30/$1.20).
- **Live MCP verification:** Claude.ai custom connector (Sonnet) and Claude Code were used to verify the deployed `/mcp` endpoint; screenshots are in `docs/screenshots/`.
- **Implementation:** developed with the OpenCode AI coding assistant; all code, tests, prompts, and guardrails are in this repository.

## Tests

```bash
cd backend
uv run pytest
```

Current suite: 68 tests (commerce guardrails, confirmation flow/expiry/user binding incl. Hinglish confirmations, simulator thresholds, token verification, time-of-day meal periods, order SSE stream events, eval checks, MCP tool error mapping). Also MCP protocol verification: `uv run python -m scripts.verify_mcp --base-url https://genie.up.railway.app` (**27/27 passed**).

## Deployment notes

Set `DATABASE_URL`, `EVAL_TOKEN_SECRET`, `OPENROUTER_API_KEY`, `MCP_PUBLIC_URL`, `MCP_ALLOWED_HOSTS`, `MCP_ALLOWED_ORIGINS`, Clerk keys/authorized parties, and the frontend `VITE_API_BASE_URL`/Clerk publishable key in the hosting provider's environment. Keep secrets out of the repository (`.env` is ignored).

### Railway (backend)

This repo includes `backend/Dockerfile`, `backend/.dockerignore`, and `backend/railway.json` for Railway.

1. Create a Railway service from the GitHub repo and set **Root Directory** to `backend`.
2. Railway detects `railway.json` / `Dockerfile` and builds the image; the service listens on `$PORT`.
3. Set these environment variables (replace `<api-host>` and `<frontend-host>` with your Railway and frontend domains, without `https://` in the host entries):

```dotenv
DATABASE_URL=postgresql+psycopg://...neon.tech/neondb?sslmode=require
EVAL_TOKEN_SECRET=<long-random-secret>
EVAL_TOKEN_TTL_SECONDS=3600
OPENROUTER_API_KEY=<key>
OPENROUTER_MODEL=<model>
OPENROUTER_BASE_URL=<base-url>
CLERK_SECRET_KEY=<clerk-secret>
CLERK_JWT_KEY=<clerk-jwt-key>
CLERK_AUTHORIZED_PARTIES=https://<frontend-host>
MCP_PUBLIC_URL=https://<api-host>/mcp
MCP_AGENT_URL=https://<api-host>/mcp
MCP_ALLOWED_HOSTS=<api-host>,<api-host>:443
MCP_ALLOWED_ORIGINS=https://<frontend-host>
TRAVEL_SPEED_KMPH=25
```

4. The Neon database is already seeded; if starting from an empty database, run `uv run python -m scripts.seed_data` locally against the Neon `DATABASE_URL` before the first deploy.
5. Verify `https://<api-host>/api/health` and `POST https://<api-host>/api/eval/token`.
6. Warm `/api/health` before running evals or hidden MCP tests because Railway Free sleeps after idle minutes.

Free-tier note: Railway Free includes $5 of usage per month and sleeps after 5–10 minutes without outbound traffic. Our app connects to Neon over SSL, so traffic keeps it warm during active use. Keep `MCP_ALLOWED_HOSTS` updated to the exact Railway hostname.

### Frontend

Deploy `frontend/` to Cloudflare Pages / Vercel / Netlify (build command `npm run build`, output `dist`, root `frontend`) and set `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_API_BASE_URL=https://<api-host>`. Add the frontend production origin to `CLERK_AUTHORIZED_PARTIES` and `MCP_ALLOWED_ORIGINS`.
