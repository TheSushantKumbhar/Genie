# Twiggy Genie architecture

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
