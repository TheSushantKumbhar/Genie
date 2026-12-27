# Twiggy Genie backend

FastAPI commerce API backed by PostgreSQL. REST endpoints and MCP tools share the same commerce service layer.

## Local setup

1. Create a PostgreSQL database named `twiggy_genie`.
2. Copy `.env.example` to `.env` and set `DATABASE_URL`, Clerk keys, authorized frontend origin, MCP public URL/host allowlist, and a long random `EVAL_TOKEN_SECRET`.
3. From `backend/`, run `uv sync`.
4. Seed the supplied catalogue and create the initial tables: `uv run python -m scripts.seed_data`. The seed script reads `backend/.env` automatically.
5. Start the API: `uv run uvicorn app.main:app --reload --port 8000 --env-file .env`.
6. Open `http://localhost:8000/docs` for the REST contract.

## Evaluator token

The contract endpoint is `POST /api/eval/token`. It creates a fresh profile and returns an app-signed bearer token accepted by REST and MCP. The request uses the exact evaluator key `budget`:

```json
{
  "diet": "veg",
  "allergens": ["peanut"],
  "city": "Bengaluru",
  "budget": 500
}
```

The response is `{ "token": "..." }`. Evaluator identities use a separate HS256 secret (`EVAL_TOKEN_SECRET`); regular web sessions are verified through Clerk. Keep both secrets out of the public repo.

## REST contract

- `GET /api/health`
- `POST /api/eval/token`
- `GET /api/profile`, `PUT /api/profile`
- `GET /api/restaurants` with `city`, `cuisine`, `veg_type`, `max_price`, `min_rating`, `max_eta_minutes`, `query`, and `open_only` filters
- `GET /api/restaurants/{restaurant_id}/menu`
- `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/{dish_id}`, `DELETE /api/cart`
- `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/{order_id}`, `GET /api/orders/{order_id}/stream` (SSE live status updates), `POST /api/orders/{order_id}/cancel`

## MCP contract

The Streamable HTTP endpoint is `/mcp`. It exposes `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. `place_order` checks a user-bound, expiring, one-time confirmation record and the current cart version. MCP restaurant search omits free-text restaurant descriptions because the dataset contains prompt-injection text there.

## Data and delivery estimate

The bundled JSON files contain the supplied 120 restaurants, 3,000 dishes, and 40 intents. Seed with the IDs unchanged because evaluator calls use them. ETA is dish preparation time plus a deterministic straight-line travel estimate at `TRAVEL_SPEED_KMPH` (25 km/h by default). Evaluator profiles have no street address or coordinates by default (an optional `address` is accepted in the token payload), so the six dataset cities use fixed city-center coordinates as their delivery origin. Orders placed without a saved address show `<city> (address not set)` as `delivery_address`.

## Deployment settings

Set the deployed API origin in `MCP_PUBLIC_URL`, the API hostname in `MCP_ALLOWED_HOSTS`, and the React origin in `MCP_ALLOWED_ORIGINS` and `CLERK_AUTHORIZED_PARTIES`. Set the Clerk session-token verification values and `EVAL_TOKEN_SECRET` in the host’s secret manager.

## Evaluation runner

With the API running and the catalogue seeded, run from `backend/`:

```bash
uv run python -m scripts.run_evaluations --limit 25
```

The runner creates a fresh evaluator profile for each intent, sends the request through the streaming chat endpoint, and reads the resulting cart. It writes `eval-results.json` with per-case checks and a summary of success rate, constraint failures, tool calls, latency, and reported token usage. Use `--limit 40` for all supplied intents, `--output path.json` to choose the report path, and `--timeout 300` to set the per-case HTTP timeout.

For a cost estimate, supply the current model prices in USD per million tokens using `--input-price` and `--output-price`, or the environment variables `EVAL_INPUT_USD_PER_MILLION` and `EVAL_OUTPUT_USD_PER_MILLION`. Without prices, cost is null. The estimate uses the usage reported by the chat stream, which may omit usage from intermediate model calls.

Checks for conversational wording use simple patterns. A case with missing evidence or an unsupported expectation is marked inconclusive. Review those cases and the recorded responses manually. A fresh conversation is used for each case, including requests such as “make it two.”

Each case can consume several OpenRouter requests. The runner executes sequentially and records API failures as errors (the 180s default timeout was raised to 300s after one slow provider turn). See the root README for the latest recorded results.

Unit tests for commerce guardrails, confirmation flow, simulator thresholds, token verification, and eval checks: `uv run pytest`.

## Genie model

Genie uses DeepSeek V4.1 Flash 1214 through OpenRouter. Add the following to
`backend/.env`, then restart the API:

```dotenv
OPENROUTER_API_KEY=your_openrouter_key
OPENROUTER_MODEL=deepseek/deepseek-v4.1-flash-1214
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1
```

Run `uv sync` from `backend/` to install the locked dependencies. The agent
uses OpenRouter's OpenAI-compatible chat API with reasoning disabled. If you
select another model, check its reasoning and tool calling support first.
Model usage is billed by OpenRouter. Run a small evaluation before the full
suite to check ordering behavior and actual usage.
