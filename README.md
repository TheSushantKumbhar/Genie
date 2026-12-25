# Twiggy Genie

Order from any MCP-capable assistant or Twiggy Genie chat. The project contains a React + TypeScript frontend and a FastAPI commerce backend, with PostgreSQL as the source of truth.

## Build order

The backend API and MCP contract are being implemented first. The frontend will consume the documented API after the REST and MCP flows are stable.

## Components

- `backend/` — FastAPI, PostgreSQL models, catalogue seed, commerce API, MCP server, and agent orchestration.
- `frontend/` — React + TypeScript + Vite app (to be added after backend contracts stabilize).

See [backend setup](backend/README.md) for local API setup and routes. Architecture and eval results will be added as the implementation is completed.
