from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv


# Load the backend-local file for development while preserving values injected
# by the deployment environment (python-dotenv does not override by default).
load_dotenv(Path(__file__).resolve().parents[1] / ".env")


def _csv_env(name: str, default: str = "") -> tuple[str, ...]:
    return tuple(part.strip() for part in os.getenv(name, default).split(",") if part.strip())


DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql+psycopg://postgres:postgres@localhost:5432/twiggy_genie",
)
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.removeprefix("postgresql://")
elif DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg://" + DATABASE_URL.removeprefix("postgres://")
CLERK_SECRET_KEY = os.getenv("CLERK_SECRET_KEY", "")
CLERK_JWT_KEY = os.getenv("CLERK_JWT_KEY", "") or None
CLERK_AUTHORIZED_PARTIES = _csv_env(
    "CLERK_AUTHORIZED_PARTIES",
    "http://localhost:5173,http://127.0.0.1:5173",
)
EVAL_TOKEN_SECRET = os.getenv("EVAL_TOKEN_SECRET", "")
EVAL_TOKEN_TTL_SECONDS = int(os.getenv("EVAL_TOKEN_TTL_SECONDS", "3600"))
TRAVEL_SPEED_KMPH = float(os.getenv("TRAVEL_SPEED_KMPH", "25"))
ORDER_STREAM_INTERVAL_SECONDS = float(os.getenv("ORDER_STREAM_INTERVAL_SECONDS", "5"))
ORDER_STREAM_MAX_SECONDS = float(os.getenv("ORDER_STREAM_MAX_SECONDS", "1800"))

MCP_AUTH_ISSUER_URL = os.getenv("MCP_AUTH_ISSUER_URL", "https://clerk.com")
MCP_PUBLIC_URL = os.getenv("MCP_PUBLIC_URL", "http://localhost:8000/mcp")
MCP_AGENT_URL = os.getenv("MCP_AGENT_URL", "http://127.0.0.1:8000/mcp")
MCP_ALLOWED_HOSTS = _csv_env("MCP_ALLOWED_HOSTS", "localhost:8000,127.0.0.1:8000")
MCP_ALLOWED_ORIGINS = _csv_env("MCP_ALLOWED_ORIGINS", "http://localhost:5173,http://localhost:6274,http://127.0.0.1:6274")
OPENROUTER_API_KEY = os.getenv("OPENROUTER_API_KEY", "")
OPENROUTER_MODEL = os.getenv("OPENROUTER_MODEL", "deepseek/deepseek-v4.1-flash-1214")
OPENROUTER_BASE_URL = os.getenv("OPENROUTER_BASE_URL", "https://openrouter.ai/api/v1")
