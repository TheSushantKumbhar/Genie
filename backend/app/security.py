from __future__ import annotations

import logging
from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Annotated, Any

import jwt
from clerk_backend_api import AuthenticateRequestOptions, authenticate_request
from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt import InvalidTokenError

from app.settings import (
    CLERK_AUTHORIZED_PARTIES,
    CLERK_JWT_KEY,
    CLERK_SECRET_KEY,
    EVAL_TOKEN_SECRET,
    EVAL_TOKEN_TTL_SECONDS,
)

bearer_scheme = HTTPBearer(auto_error=False)
EVAL_ISSUER = "twiggy-genie-eval"
MCP_AGENT_ISSUER = "twiggy-genie-agent"
MCP_AGENT_AUDIENCE = "twiggy-genie-mcp"
MCP_AGENT_TOKEN_TTL_SECONDS = 15 * 60
logger = logging.getLogger(__name__)


def make_eval_token(user_id: str) -> str:
    if not EVAL_TOKEN_SECRET:
        raise HTTPException(status_code=503, detail="Evaluator token signing is not configured")
    now = int(datetime.now(timezone.utc).timestamp())
    return jwt.encode(
        {"sub": user_id, "iss": EVAL_ISSUER, "iat": now, "exp": now + EVAL_TOKEN_TTL_SECONDS},
        EVAL_TOKEN_SECRET,
        algorithm="HS256",
    )


def make_internal_mcp_token(user_id: str) -> str:
    """Mint a short-lived backend-only identity token for this user's MCP calls."""
    if not EVAL_TOKEN_SECRET:
        raise HTTPException(status_code=503, detail="Internal MCP token signing is not configured")
    now = int(datetime.now(timezone.utc).timestamp())
    return jwt.encode(
        {
            "sub": user_id,
            "iss": MCP_AGENT_ISSUER,
            "aud": MCP_AGENT_AUDIENCE,
            "iat": now,
            "exp": now + MCP_AGENT_TOKEN_TTL_SECONDS,
        },
        EVAL_TOKEN_SECRET,
        algorithm="HS256",
    )


def _eval_user_id(token: str) -> str | None:
    if not EVAL_TOKEN_SECRET:
        return None
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            EVAL_TOKEN_SECRET,
            algorithms=["HS256"],
            issuer=EVAL_ISSUER,
            options={"require": ["sub", "iss", "exp"]},
        )
    except InvalidTokenError:
        return None
    return str(claims["sub"])


def _internal_mcp_user_id(token: str) -> str | None:
    if not EVAL_TOKEN_SECRET:
        return None
    try:
        claims: dict[str, Any] = jwt.decode(
            token,
            EVAL_TOKEN_SECRET,
            algorithms=["HS256"],
            issuer=MCP_AGENT_ISSUER,
            audience=MCP_AGENT_AUDIENCE,
            options={"require": ["sub", "iss", "aud", "exp"]},
        )
    except InvalidTokenError:
        return None
    return str(claims["sub"])


def _clerk_user_id(token: str, request: Request | None = None) -> str | None:
    if not CLERK_SECRET_KEY:
        return None

    request_like = request or SimpleNamespace(headers={"Authorization": f"Bearer {token}"})
    try:
        auth_state = authenticate_request(
            request_like,
            AuthenticateRequestOptions(
                secret_key=CLERK_SECRET_KEY,
                jwt_key=CLERK_JWT_KEY,
                authorized_parties=list(CLERK_AUTHORIZED_PARTIES),
                accepts_token=["session_token"],
            ),
        )
    except Exception as error:
        logger.warning("Clerk bearer verification raised %s", type(error).__name__)
        return None
    if not auth_state.is_signed_in or not auth_state.payload:
        reason = getattr(auth_state, "reason", None)
        origin = request.headers.get("origin", "") if request is not None else ""
        logger.warning(
            "Clerk rejected bearer token: reason=%s origin=%s",
            getattr(reason, "value", reason) or "unknown",
            origin or "(not supplied)",
        )
        return None
    subject = auth_state.payload.get("sub")
    return str(subject) if subject else None


def verify_user_token(token: str, request: Request | None = None) -> str | None:
    eval_user_id = _eval_user_id(token)
    return eval_user_id or _clerk_user_id(token, request)


def verify_mcp_user_token(token: str, request: Request | None = None) -> str | None:
    """MCP accepts evaluator tokens, backend-minted agent tokens, or Clerk sessions."""
    return (
        _eval_user_id(token)
        or _internal_mcp_user_id(token)
        or _clerk_user_id(token, request)
    )


def require_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer_scheme)],
) -> str:
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise HTTPException(status_code=401, detail="Bearer token required", headers={"WWW-Authenticate": "Bearer"})
    user_id = verify_user_token(credentials.credentials, request)
    if user_id is None:
        raise HTTPException(status_code=401, detail="Invalid bearer token", headers={"WWW-Authenticate": "Bearer"})
    return user_id
