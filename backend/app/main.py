from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import router
from app.mcp_server import mcp_app, mcp_server
from app.settings import CLERK_AUTHORIZED_PARTIES


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with mcp_server.session_manager.run():
        yield


app = FastAPI(
    title="Twiggy Genie Commerce API",
    version="0.1.0",
    description="Commerce REST API and authenticated MCP server for Twiggy Genie.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(CLERK_AUTHORIZED_PARTIES),
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["*"],
    expose_headers=["Mcp-Session-Id", "Mcp-Protocol-Version"],
)
app.include_router(router)
# Mount last: the ASGI mount owns /mcp and the SDK's auth/discovery endpoints.
app.mount("/", mcp_app)
