# Twiggy Genie architecture diagram

![Twiggy Genie system architecture](architecture.svg)

## LangGraph execution

See the [LangGraph diagram and execution guide](langgraph.md).

## Reading the diagram

- The React app uses Clerk for sign in and calls the FastAPI REST API. Chat responses stream over server sent events.
- The LangGraph agent calls the configured model provider and invokes commerce tools through the MCP client. The MCP server is mounted in the same FastAPI application at `/mcp`.
- External MCP clients can call that endpoint directly. REST and MCP share the commerce service and PostgreSQL data.
- The commerce service computes ETA and enforces ordering rules. Tracking reads derive the simulated status from elapsed time. The web app polls for updates.
- The seed script loads the supplied catalogue into PostgreSQL.

The model endpoint is configured through environment variables. The default is OpenRouter with DeepSeek V4.1 Flash. Hosting configuration includes Railway for the backend and Vercel for the frontend.

## Editing

The diagram source is [architecture.dot](architecture.dot). To regenerate the SVG with Graphviz, run

```bash
dot -Tsvg docs/architecture.dot -o docs/architecture.svg
```

## Live MCP verification screenshots

Screenshots from a live Claude.ai custom-connector session against `https://genie.up.railway.app/mcp`:

- [chat1.png](screenshots/chat1.png) — all eight MCP tools and inputs
- [chat2.png](screenshots/chat2.png) — `search_restaurants` results
- [chat3.png](screenshots/chat3.png) — `get_menu` for R001
- [chat4.png](screenshots/chat4.png) — cart preview + confirmation ID
- [chat5.png](screenshots/chat5.png) — `place_order` with order ID and delivery address
- [chat6.png](screenshots/chat6.png) — `track_order` simulated status
- [chat7.png](screenshots/chat7.png) — `cancel_order`
- [chat8.png](screenshots/chat8.png) — allergen guardrail rejection
