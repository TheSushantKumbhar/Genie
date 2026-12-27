from contextlib import nullcontext

import pytest
from fastapi import HTTPException

from app import api


def _session_factory():
    return nullcontext(None)


def test_order_stream_emits_initial_and_status_changes(monkeypatch):
    payloads = iter(
        [
            {"id": "o1", "status": "PLACED"},
            {"id": "o1", "status": "PLACED"},
            {"id": "o1", "status": "ACCEPTED"},
            {"id": "o1", "status": "CANCELLED"},
        ]
    )
    monkeypatch.setattr(api, "track_order", lambda db, user_id, order_id: next(payloads))

    events = list(
        api._order_stream_events(
            "u1",
            "o1",
            session_factory=_session_factory,
            interval_seconds=0,
            max_seconds=5,
        )
    )
    order_events = [event for event in events if event.startswith("event: order")]
    assert len(order_events) == 3
    assert "PLACED" in order_events[0]
    assert "ACCEPTED" in order_events[1]
    assert "CANCELLED" in order_events[2]
    assert any("keep-alive" in event for event in events)


def test_order_stream_stops_immediately_for_terminal_order(monkeypatch):
    monkeypatch.setattr(
        api,
        "track_order",
        lambda db, user_id, order_id: {"id": "o1", "status": "DELIVERED"},
    )
    events = list(
        api._order_stream_events(
            "u1",
            "o1",
            session_factory=_session_factory,
            interval_seconds=0,
            max_seconds=5,
        )
    )
    assert len(events) == 1
    assert "DELIVERED" in events[0]


def test_order_stream_emits_error_if_tracking_fails_mid_stream(monkeypatch):
    calls = {"count": 0}

    def track(db, user_id, order_id):
        calls["count"] += 1
        if calls["count"] == 1:
            return {"id": "o1", "status": "PLACED"}
        raise HTTPException(status_code=404, detail="Order not found")

    monkeypatch.setattr(api, "track_order", track)
    events = list(
        api._order_stream_events(
            "u1",
            "o1",
            session_factory=_session_factory,
            interval_seconds=0,
            max_seconds=5,
        )
    )
    assert any(event.startswith("event: error") for event in events)
    assert "Order not found" in events[-1]
