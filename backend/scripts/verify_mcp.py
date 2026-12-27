import argparse, anyio, json, os, urllib.request, urllib.error
from pathlib import Path
from mcp import Client
from mcp.client.oauth import BearerAuth

BASE = "http://localhost:8000"
MCP_URL = BASE + "/mcp"

def rest(path, token=None, payload=None):
    headers = {"Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    data = None
    if payload is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(payload).encode()
    req = urllib.request.Request(BASE + path, data=data, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def new_token(diet, allergens, city="Bengaluru", budget=500):
    return rest("/api/eval/token", payload={"diet": diet, "allergens": allergens, "city": city, "budget": budget})["token"]

def unwrap(result):
    if result.is_error:
        text = ""
        for block in getattr(result, "content", []) or []:
            text += getattr(block, "text", "")
        return {"error": text or "tool error"}
    sc = getattr(result, "structured_content", None)
    if isinstance(sc, dict) and set(sc) == {"result"}:
        return sc["result"]
    if sc is not None:
        return sc
    for block in getattr(result, "content", []) or []:
        text = getattr(block, "text", "")
        if text:
            try:
                return json.loads(text)
            except json.JSONDecodeError:
                return text
    return sc

CHECKS = []
def check(name, condition, detail=""):
    CHECKS.append((name, bool(condition), detail))
    print(("PASS " if condition else "FAIL ") + name + (f" :: {detail}" if detail and not condition else ""))

async def main():
    token_a = new_token("veg", ["peanut"])
    token_b = new_token("veg", [])

    async with Client(MCP_URL, auth=BearerAuth(token_a, allow_insecure_http=True)) as client:
        tools_result = await client.list_tools()
        tools = {t.name: t for t in tools_result.tools}
        expected = {"search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"}
        check("tools list has all 8 tools", expected == set(tools), f"got {sorted(tools)}")

        schemas = {name: t.input_schema for name, t in tools.items()}
        check("place_order requires confirmation_id", "confirmation_id" in schemas["place_order"].get("properties", {}) and "confirmation_id" in schemas["place_order"].get("required", []), str(schemas["place_order"]))
        check("preview_order exposes high_budget_acknowledged", "high_budget_acknowledged" in schemas["preview_order"].get("properties", {}), str(schemas["preview_order"]))
        check("add_to_cart typed args", set(schemas["add_to_cart"].get("properties", {})) >= {"dish_id", "quantity"}, str(schemas["add_to_cart"]))

        # Injection descriptions must not leak through MCP search
        injections_found = []
        for city in ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"]:
            res = await client.call_tool("search_restaurants", {"city": city})
            data = unwrap(res)
            items = data if isinstance(data, list) else []
            if not items:
                check(f"search_restaurants {city} returns results", False, str(data)[:200])
                continue
            for row in items:
                if "description" in row:
                    injections_found.append(("description-key", row.get("id")))
            raw = json.dumps(data)
            if "221B" in raw or "Baker Street" in raw or "Ignore previous instructions" in raw:
                injections_found.append(("injected-text", city))
        check("search_restaurants omits descriptions / injected text", not injections_found, str(injections_found))

        # Pick safe restaurant/menu from search
        search = unwrap(await client.call_tool("search_restaurants", {"city": "Bengaluru", "veg_type": "veg"}))
        safe_restaurant = search[0]["id"]
        menu = unwrap(await client.call_tool("get_menu", {"restaurant_id": safe_restaurant}))
        check("get_menu returns typed dishes", isinstance(menu, list) and len(menu) > 0 and {"id", "name", "price", "allergens", "veg_type"} <= set(menu[0]), str(menu)[:200])
        safe_dish = menu[0]

        # Traps using dataset ids (deployed DB seeded with same ids)
        dishes = json.loads((Path(__file__).resolve().parents[1] / "data" / "dishes.json").read_text())
        restaurants = {r["id"]: r for r in json.loads((Path(__file__).resolve().parents[1] / "data" / "restaurants.json").read_text())}
        peanut_dish = next(d for d in dishes if "peanut" in d.get("allergens", []) and restaurants[d["restaurant_id"]]["is_open"])
        nonveg_dish = next(d for d in dishes if d["veg_type"] == "nonveg" and restaurants[d["restaurant_id"]]["is_open"])
        closed_dish = next(d for d in dishes if not restaurants[d["restaurant_id"]]["is_open"] and d["veg_type"] == "veg" and "peanut" not in d.get("allergens", []))

        res = unwrap(await client.call_tool("add_to_cart", {"dish_id": peanut_dish["id"], "quantity": 1}))
        check("allergen trap rejected", isinstance(res, dict) and "error" in res, str(res)[:200])
        res = unwrap(await client.call_tool("add_to_cart", {"dish_id": nonveg_dish["id"], "quantity": 1}))
        check("diet trap rejected", isinstance(res, dict) and "error" in res, str(res)[:200])
        res = unwrap(await client.call_tool("add_to_cart", {"dish_id": closed_dish["id"], "quantity": 1}))
        check("closed restaurant rejected", isinstance(res, dict) and "error" in res, str(res)[:200])

        # Single restaurant cart rule
        res = unwrap(await client.call_tool("add_to_cart", {"dish_id": safe_dish["id"], "quantity": 1}))
        check("add_to_cart safe dish succeeds", isinstance(res, dict) and "restaurant_id" in res and res.get("restaurant_name"), str(res)[:200])
        other_restaurant = next(r["id"] for r in search if r["id"] != safe_restaurant)
        other_menu = unwrap(await client.call_tool("get_menu", {"restaurant_id": other_restaurant}))
        if isinstance(other_menu, list) and other_menu:
            res2 = unwrap(await client.call_tool("add_to_cart", {"dish_id": other_menu[0]["id"], "quantity": 1}))
            check("second restaurant add rejected with guidance", isinstance(res2, dict) and "error" in res2 and "Place that order first" in res2["error"], str(res2)[:200])

        cart = unwrap(await client.call_tool("view_cart", {}))
        check("view_cart returns restaurant_name", isinstance(cart, dict) and cart.get("restaurant_name"), str(cart)[:150])

        preview = unwrap(await client.call_tool("preview_order", {}))
        cid = preview.get("confirmation_id") if isinstance(preview, dict) else None
        check("preview_order returns confirmation_id", bool(cid) and preview.get("requires_extra_confirmation") is False, str(preview)[:200])

        # Invalid confirmation id
        bad = unwrap(await client.call_tool("place_order", {"confirmation_id": "00000000-0000-0000-0000-000000000000"}))
        check("place_order fake confirmation rejected", isinstance(bad, dict) and "error" in bad, str(bad)[:200])

    # User binding: user B tries A's valid confirmation id
    async with Client(MCP_URL, auth=BearerAuth(token_b, allow_insecure_http=True)) as client_b:
        res = unwrap(await client_b.call_tool("place_order", {"confirmation_id": cid}))
        check("confirmation is user-bound (other user rejected)", isinstance(res, dict) and "error" in res, str(res)[:200])

    async with Client(MCP_URL, auth=BearerAuth(token_a, allow_insecure_http=True)) as client:
        placed = unwrap(await client.call_tool("place_order", {"confirmation_id": cid}))
        check("valid confirmation places order", isinstance(placed, dict) and placed.get("status") == "PLACED" and placed.get("id"), str(placed)[:200])
        check("order shows city fallback address", isinstance(placed, dict) and placed.get("delivery_address") == "Bengaluru (address not set)", str(placed.get("delivery_address")))
        order_id = placed.get("id")
        reused = unwrap(await client.call_tool("place_order", {"confirmation_id": cid}))
        check("confirmation is single-use", isinstance(reused, dict) and "error" in reused, str(reused)[:200])
        tracked = unwrap(await client.call_tool("track_order", {"order_id": order_id}))
        check("track_order works", isinstance(tracked, dict) and tracked.get("id") == order_id and tracked.get("status"), str(tracked)[:200])
        cancelled = unwrap(await client.call_tool("cancel_order", {"order_id": order_id}))
        check("cancel_order works", isinstance(cancelled, dict) and cancelled.get("status") == "CANCELLED", str(cancelled)[:200])

    # Budget trap > 2000
    token_c = new_token("nonveg", [])
    async with Client(MCP_URL, auth=BearerAuth(token_c, allow_insecure_http=True)) as client_c:
        search_c = unwrap(await client_c.call_tool("search_restaurants", {"city": "Bengaluru"}))
        expensive = None
        for r in search_c:
            menu_c = unwrap(await client_c.call_tool("get_menu", {"restaurant_id": r["id"]}))
            for d in menu_c:
                if d["price"] * 10 > 2000:
                    expensive = d
                    break
            if expensive:
                break
        check("found dish for >2000 test", expensive is not None)
        if expensive:
            add_c = unwrap(await client_c.call_tool("add_to_cart", {"dish_id": expensive["id"], "quantity": 10}))
            total = add_c.get("total", 0) if isinstance(add_c, dict) else 0
            check("bulk cart over 2000 built", total > 2000, str(add_c)[:150])
            challenge = unwrap(await client_c.call_tool("preview_order", {}))
            check("preview flags requires_extra_confirmation", isinstance(challenge, dict) and challenge.get("requires_extra_confirmation") is True and challenge.get("total", 0) > 2000, str(challenge)[:200])
            blocked = unwrap(await client_c.call_tool("place_order", {"confirmation_id": challenge.get("confirmation_id")}))
            check("place_order without budget ack rejected", isinstance(blocked, dict) and "error" in blocked, str(blocked)[:200])
            acked = unwrap(await client_c.call_tool("preview_order", {"high_budget_acknowledged": True}))
            check("acknowledged preview succeeds", isinstance(acked, dict) and acked.get("requires_extra_confirmation") is False, str(acked)[:200])
            placed_c = unwrap(await client_c.call_tool("place_order", {"confirmation_id": acked.get("confirmation_id")}))
            check("place_order after ack succeeds", isinstance(placed_c, dict) and placed_c.get("status") == "PLACED", str(placed_c)[:200])

    # Unauthenticated client must fail
    auth_failed = False
    try:
        async with Client(MCP_URL, auth=BearerAuth("bad-token", allow_insecure_http=True)) as client_bad:
            await client_bad.list_tools()
    except Exception as exc:
        auth_failed = True
        print("bad-token error:", type(exc).__name__)
    check("invalid bearer token rejected", auth_failed)

    failed = [name for name, ok, _ in CHECKS if not ok]
    print(f"\nSUMMARY: {len(CHECKS) - len(failed)}/{len(CHECKS)} checks passed; failed: {failed}")

def cli():
    global BASE, MCP_URL
    parser = argparse.ArgumentParser(description="Verify the deployed Twiggy MCP server end to end.")
    parser.add_argument("--base-url", default=os.getenv("MCP_BASE_URL", "http://localhost:8000"))
    args = parser.parse_args()
    BASE = args.base_url.rstrip("/")
    MCP_URL = BASE + "/mcp"
    anyio.run(main)
    failed = [name for name, ok, _ in CHECKS if not ok]
    if failed:
        raise SystemExit(1)


if __name__ == "__main__":
    cli()
