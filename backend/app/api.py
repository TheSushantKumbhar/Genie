from __future__ import annotations

import json
import logging
import time
from collections.abc import Iterator
from datetime import datetime, timedelta, timezone
from typing import Annotated, Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import StreamingResponse
from langchain_core.messages import AIMessage, BaseMessage, HumanMessage
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.agent import (
    build_genie_graph,
    is_discovery_request,
    resolve_user_confirmation,
    serializable_history,
    text_content,
)
from app.database import SessionLocal, get_db
from app.models import ChatConversation, Order, UserProfile
from app.schemas import (
    ChatInput,
    CartItemInput,
    CartItemQuantityInput,
    CartOutput,
    ConversationOutput,
    ConversationSummary,
    EvalTokenInput,
    OrderOutput,
    PlaceOrderInput,
    PreviewInput,
    PreviewOutput,
    ProfileInput,
    ProfileOutput,
    RestaurantOutput,
    DishOutput,
)
from app.security import make_eval_token, make_internal_mcp_token, require_user
from app.settings import (
    OPENROUTER_API_KEY,
    ORDER_STREAM_INTERVAL_SECONDS,
    ORDER_STREAM_MAX_SECONDS,
)
from app.services.commerce import (
    add_cart_item,
    cart_payload,
    cancel_order as cancel_order_service,
    clear_cart,
    get_menu,
    get_or_create_cart,
    place_order,
    preview_order,
    profile_for_user,
    search_restaurants,
    set_cart_item_quantity,
    track_order,
    upsert_profile,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api")
DbDep = Annotated[Session, Depends(get_db)]
UserDep = Annotated[str, Depends(require_user)]


def _event(name: str, data: dict[str, Any]) -> str:
    return f"event: {name}\ndata: {json.dumps(data, ensure_ascii=False, default=str)}\n\n"


def _chat_messages(history: list[dict[str, str]]) -> list[BaseMessage]:
    messages: list[BaseMessage] = []
    for item in history:
        if item.get("role") == "user":
            messages.append(HumanMessage(content=item.get("content", "")))
        elif item.get("role") == "assistant":
            messages.append(AIMessage(content=item.get("content", "")))
    return messages


def _message_and_metadata(data: Any) -> tuple[Any, dict[str, Any]]:
    if isinstance(data, (tuple, list)) and len(data) >= 2:
        metadata = data[1] if isinstance(data[1], dict) else {}
        return data[0], metadata
    return data, {}


def _event_message_text(message: Any) -> str:
    if isinstance(message, BaseMessage):
        return text_content(message)
    if isinstance(message, dict):
        content = message.get("content", "")
        if isinstance(content, str):
            return content
        if isinstance(content, list):
            return "".join(
                str(block.get("text", ""))
                for block in content
                if isinstance(block, dict) and block.get("type") in {"text", "output_text"}
            )
    return ""


def _chat_stream(
    graph: Any,
    runtime: dict[str, Any],
    user_id: str,
    history: list[dict[str, str]],
    conversation_id: str,
) -> Iterator[str]:
    started = time.perf_counter()
    response_parts: list[str] = []
    usage = {"input_tokens": 0, "output_tokens": 0}
    yield _event("meta", {"conversation_id": conversation_id})
    try:
        stream = graph.stream(
            {"messages": _chat_messages(history)},
            stream_mode=["messages", "updates"],
            version="v2",
            # Ten tool calls take at most twenty graph steps, then one final answer.
            config={
                "recursion_limit": 24,
                "configurable": {"thread_id": conversation_id},
            },
        )
        for part in stream:
            if not isinstance(part, dict):
                continue
            if part.get("type") == "messages":
                chunk, metadata = _message_and_metadata(part.get("data"))
                if metadata.get("langgraph_node") != "agent":
                    continue
                token = _event_message_text(chunk)
                if token:
                    response_parts.append(token)
                    yield _event("token", {"text": token})
                chunk_usage = getattr(chunk, "usage_metadata", None)
                if isinstance(chunk_usage, dict):
                    usage["input_tokens"] = max(usage["input_tokens"], int(chunk_usage.get("input_tokens", 0)))
                    usage["output_tokens"] = max(usage["output_tokens"], int(chunk_usage.get("output_tokens", 0)))
            elif part.get("type") == "updates":
                update = part.get("data", {})
                if not isinstance(update, dict):
                    continue
                for node_name, node_update in update.items():
                    if not isinstance(node_update, dict):
                        continue
                    for message in node_update.get("messages", []):
                        if node_name == "agent":
                            for call in getattr(message, "tool_calls", []) or []:
                                yield _event("tool_call", {
                                    "name": call.get("name"),
                                    "arguments": call.get("args", {}),
                                    "id": call.get("id"),
                                })
                        elif node_name == "tools":
                            yield _event("tool_result", {
                                "name": getattr(message, "name", None),
                                "result": _event_message_text(message),
                                "is_error": bool(getattr(message, "status", "") == "error"),
                            })

        response_text = "".join(response_parts).strip()
        if not response_text:
            response_text = "I couldn't complete that request. Please try again."
        pending_confirmation_id = runtime.get("pending_confirmation_id")
        pending_requires_budget_ack = bool(runtime.get("pending_requires_budget_ack"))
        with SessionLocal.begin() as stream_db:
            conversation = stream_db.scalar(
                select(ChatConversation).where(
                    ChatConversation.id == conversation_id,
                    ChatConversation.user_id == user_id,
                )
            )
            if conversation is None:
                raise RuntimeError("Conversation disappeared during the stream")
            conversation.messages = serializable_history(list(conversation.messages or []), response_text)
            conversation.pending_confirmation_id = pending_confirmation_id
            conversation.pending_requires_budget_ack = pending_requires_budget_ack
        elapsed_ms = round((time.perf_counter() - started) * 1000)
        yield _event("done", {
            "conversation_id": conversation_id,
            "response": response_text,
            "elapsed_ms": elapsed_ms,
            "usage": usage,
            "pending_confirmation": bool(pending_confirmation_id),
            "requires_budget_ack": pending_requires_budget_ack,
            "order": runtime.get("placed_order") if runtime.get("order_placed") else None,
        })
    except Exception:
        logger.exception("Genie chat stream failed")
        yield _event("error", {"message": "The assistant couldn't complete this turn. Please try again."})


def _meal_period(hour: int) -> str:
    if 5 <= hour < 11:
        return "breakfast time"
    if 11 <= hour < 16:
        return "lunch time"
    if 16 <= hour < 19:
        return "evening snacks time"
    return "dinner time"


def _ist_time_context() -> str:
    now = datetime.now(timezone(timedelta(hours=5, minutes=30)))
    return f"Current local time: {now.strftime('%H:%M')} IST ({_meal_period(now.hour)})"


def _conversation_messages(raw: Any) -> list[dict[str, str]]:
    return [
        {"role": item["role"], "content": str(item.get("content", ""))}
        for item in (raw or [])
        if isinstance(item, dict) and item.get("role") in {"user", "assistant"}
    ]


def _collapse(text: str, limit: int) -> str:
    collapsed = " ".join(str(text).split())
    return collapsed if len(collapsed) <= limit else collapsed[: limit - 1].rstrip() + "…"


def _conversation_title(messages: list[dict[str, str]]) -> str:
    first_user = next((m["content"] for m in messages if m["role"] == "user" and m["content"]), "")
    return _collapse(first_user, 60) if first_user else "New chat"


def _conversation_summary(conversation: ChatConversation) -> dict[str, Any]:
    messages = _conversation_messages(conversation.messages)
    preview = _collapse(messages[-1]["content"], 90) if messages else ""
    return {
        "id": conversation.id,
        "title": _conversation_title(messages),
        "preview": preview,
        "message_count": len(messages),
        "created_at": conversation.created_at.isoformat(),
        "updated_at": conversation.updated_at.isoformat(),
    }


@router.get("/conversations", response_model=list[ConversationSummary])
def list_conversations(db: DbDep, user_id: UserDep) -> list[dict[str, Any]]:
    rows = db.scalars(
        select(ChatConversation)
        .where(ChatConversation.user_id == user_id)
        .order_by(ChatConversation.updated_at.desc())
    ).all()
    return [_conversation_summary(row) for row in rows if _conversation_messages(row.messages)]


@router.get("/conversations/{conversation_id}", response_model=ConversationOutput)
def read_conversation(conversation_id: str, db: DbDep, user_id: UserDep) -> dict[str, Any]:
    conversation = db.scalar(
        select(ChatConversation).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    messages = _conversation_messages(conversation.messages)
    return {
        "id": conversation.id,
        "title": _conversation_title(messages),
        "messages": messages,
        "pending_confirmation": bool(conversation.pending_confirmation_id),
        "requires_budget_ack": bool(conversation.pending_requires_budget_ack),
        "created_at": conversation.created_at.isoformat(),
        "updated_at": conversation.updated_at.isoformat(),
    }


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, db: DbDep, user_id: UserDep) -> dict[str, str]:
    conversation = db.scalar(
        select(ChatConversation).where(
            ChatConversation.id == conversation_id,
            ChatConversation.user_id == user_id,
        )
    )
    if conversation is None:
        raise HTTPException(status_code=404, detail="Conversation not found")
    db.delete(conversation)
    db.commit()
    return {"deleted": conversation_id}


@router.post("/chat")
def chat(
    data: ChatInput,
    db: DbDep,
    user_id: UserDep,
) -> StreamingResponse:
    if not OPENROUTER_API_KEY:
        raise HTTPException(status_code=503, detail="Genie chat is not configured; set OPENROUTER_API_KEY")
    profile = profile_for_user(db, user_id)
    if data.conversation_id:
        conversation = db.scalar(
            select(ChatConversation).where(
                ChatConversation.id == data.conversation_id,
                ChatConversation.user_id == user_id,
            )
        )
        if conversation is None:
            raise HTTPException(status_code=404, detail="Conversation not found")
    else:
        conversation = ChatConversation(user_id=user_id, messages=[])
        db.add(conversation)
        db.flush()

    history = list(conversation.messages or [])
    history.append({"role": "user", "content": data.message.strip()})
    history = history[-40:]
    conversation.messages = history
    conversation_id = conversation.id
    pending_id = conversation.pending_confirmation_id
    pending_budget_ack = conversation.pending_requires_budget_ack
    user_confirmed = resolve_user_confirmation(pending_id, data.message)
    discovery_mode = (not user_confirmed) and is_discovery_request(data.message)
    db.commit()

    graph, runtime = build_genie_graph(
        make_internal_mcp_token(user_id),
        profile_context=(
            f"City: {profile.city}; diet: {profile.diet}; "
            f"allergens: {', '.join(profile.allergens or []) or 'none'}; "
            f"default budget: ₹{profile.default_budget}. {_ist_time_context()}"
        ),
        pending_confirmation_id=pending_id,
        pending_requires_budget_ack=pending_budget_ack,
        user_confirmed=user_confirmed,
        discovery_mode=discovery_mode,
    )
    return StreamingResponse(
        _chat_stream(graph, runtime, user_id, history, conversation_id),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.get("/profile", response_model=ProfileOutput)
def read_profile(db: DbDep, user_id: UserDep) -> UserProfile:
    return profile_for_user(db, user_id)


@router.put("/profile", response_model=ProfileOutput)
def save_profile(data: ProfileInput, db: DbDep, user_id: UserDep) -> UserProfile:
    return upsert_profile(db, user_id, data)


@router.post("/eval/token", status_code=status.HTTP_201_CREATED)
def create_evaluator_token(data: EvalTokenInput, db: DbDep) -> dict[str, str]:
    """Create a fresh evaluator profile and a bearer token accepted by REST and MCP."""
    user_id = f"eval_{uuid4().hex}"
    token = make_eval_token(user_id)
    upsert_profile(db, user_id, data.profile_input())
    return {"token": token}


@router.get("/restaurants", response_model=list[RestaurantOutput])
def restaurants(
    db: DbDep,
    user_id: UserDep,
    city: str | None = None,
    cuisine: str | None = None,
    max_price: int | None = Query(default=None, ge=0),
    min_rating: float | None = Query(default=None, ge=0, le=5),
    max_eta_minutes: int | None = Query(default=None, ge=1),
    veg_type: Literal["veg", "egg", "nonveg"] | None = None,
    query: str | None = None,
    open_only: bool = True,
) -> list[dict]:
    profile = profile_for_user(db, user_id)
    return search_restaurants(
        db,
        profile,
        city=city,
        cuisine=cuisine,
        max_price=max_price,
        min_rating=min_rating,
        max_eta_minutes=max_eta_minutes,
        veg_type=veg_type,
        query=query,
        open_only=open_only,
    )


@router.get("/restaurants/{restaurant_id}/menu", response_model=list[DishOutput])
def restaurant_menu(
    restaurant_id: str,
    db: DbDep,
    user_id: UserDep,
    max_price: int | None = Query(default=None, ge=0),
) -> list[dict]:
    profile = profile_for_user(db, user_id)
    return get_menu(db, profile, restaurant_id, max_price=max_price)


@router.get("/cart", response_model=CartOutput)
def read_cart(db: DbDep, user_id: UserDep) -> dict:
    profile = profile_for_user(db, user_id)
    return cart_payload(db, profile, get_or_create_cart(db, user_id))


@router.post("/cart/items", response_model=CartOutput)
def add_item(data: CartItemInput, db: DbDep, user_id: UserDep) -> dict:
    profile = profile_for_user(db, user_id)
    cart = add_cart_item(db, profile, data.dish_id, data.quantity)
    return cart_payload(db, profile, cart)


@router.patch("/cart/items/{dish_id}", response_model=CartOutput)
def update_item(dish_id: str, data: CartItemQuantityInput, db: DbDep, user_id: UserDep) -> dict:
    profile = profile_for_user(db, user_id)
    cart = set_cart_item_quantity(db, profile, dish_id, data.quantity)
    return cart_payload(db, profile, cart)


@router.delete("/cart", response_model=CartOutput)
def empty_cart(db: DbDep, user_id: UserDep) -> dict:
    profile = profile_for_user(db, user_id)
    return cart_payload(db, profile, clear_cart(db, profile))


@router.post("/orders/preview", response_model=PreviewOutput)
def preview(db: DbDep, user_id: UserDep, data: PreviewInput | None = None) -> dict:
    profile = profile_for_user(db, user_id)
    return preview_order(db, profile, high_budget_acknowledged=bool(data and data.high_budget_acknowledged))


@router.post("/orders", response_model=OrderOutput, status_code=status.HTTP_201_CREATED)
def create_order(data: PlaceOrderInput, db: DbDep, user_id: UserDep) -> dict:
    profile = profile_for_user(db, user_id)
    # profile_for_user has opened an implicit read transaction; close it before the order transaction.
    db.commit()
    return place_order(db, profile, data.confirmation_id)


@router.get("/orders", response_model=list[OrderOutput])
def list_orders(db: DbDep, user_id: UserDep) -> list[dict]:
    rows = db.scalars(
        select(Order).where(Order.user_id == user_id).order_by(Order.placed_at.desc()).options(selectinload(Order.items))
    ).all()
    return [track_order(db, user_id, row.id) for row in rows]


@router.get("/orders/{order_id}", response_model=OrderOutput)
def get_order(order_id: str, db: DbDep, user_id: UserDep) -> dict:
    return track_order(db, user_id, order_id)


TERMINAL_ORDER_STATUSES = {"DELIVERED", "CANCELLED"}


def _order_stream_events(
    user_id: str,
    order_id: str,
    *,
    session_factory=SessionLocal,
    interval_seconds: float | None = None,
    max_seconds: float | None = None,
) -> Iterator[str]:
    interval = ORDER_STREAM_INTERVAL_SECONDS if interval_seconds is None else interval_seconds
    duration = ORDER_STREAM_MAX_SECONDS if max_seconds is None else max_seconds
    deadline = time.monotonic() + max(0.0, duration)

    with session_factory() as db:
        payload = track_order(db, user_id, order_id)
    yield _event("order", payload)
    last_status = payload["status"]
    if last_status in TERMINAL_ORDER_STATUSES:
        return

    while time.monotonic() < deadline:
        if interval > 0:
            time.sleep(interval)
        if time.monotonic() >= deadline:
            return
        try:
            with session_factory() as db:
                payload = track_order(db, user_id, order_id)
        except HTTPException as exc:
            yield _event("error", {"message": str(exc.detail)})
            return
        if payload["status"] != last_status:
            last_status = payload["status"]
            yield _event("order", payload)
            if last_status in TERMINAL_ORDER_STATUSES:
                return
        else:
            yield ": keep-alive\n\n"


@router.get("/orders/{order_id}/stream")
def stream_order(order_id: str, db: DbDep, user_id: UserDep) -> StreamingResponse:
    track_order(db, user_id, order_id)
    return StreamingResponse(
        _order_stream_events(user_id, order_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "Connection": "keep-alive",
        },
    )


@router.post("/orders/{order_id}/cancel", response_model=OrderOutput)
def cancel_order_route(order_id: str, db: DbDep, user_id: UserDep) -> dict:
    return cancel_order_service(db, user_id, order_id)


@router.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
