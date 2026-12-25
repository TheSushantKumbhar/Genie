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
- `POST /api/orders/preview`, `POST /api/orders`, `GET /api/orders`, `GET /api/orders/{order_id}`, `POST /api/orders/{order_id}/cancel`

## MCP contract

The Streamable HTTP endpoint is `/mcp`. It exposes `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, and `cancel_order`. `place_order` checks a user-bound, expiring, one-time confirmation record and the current cart version. MCP restaurant search omits free-text restaurant descriptions because the dataset contains prompt-injection text there.

## Data and delivery estimate

The bundled JSON files contain the supplied 120 restaurants, 3,000 dishes, and 40 intents. Seed with the IDs unchanged because evaluator calls use them. ETA is dish preparation time plus a deterministic straight-line travel estimate at `TRAVEL_SPEED_KMPH` (25 km/h by default). Evaluator profiles have no street address or coordinates, so the six dataset cities use fixed city-center coordinates as their delivery origin.

## Deployment settings

Set the deployed API origin in `MCP_PUBLIC_URL`, the API hostname in `MCP_ALLOWED_HOSTS`, and the React origin in `MCP_ALLOWED_ORIGINS` and `CLERK_AUTHORIZED_PARTIES`. Set the Clerk session-token verification values and `EVAL_TOKEN_SECRET` in the host’s secret manager.
