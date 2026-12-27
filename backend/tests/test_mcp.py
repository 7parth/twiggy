import asyncio

import httpx
import pytest
from app.config import settings
from app.main import app
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client
from twiggy_mcp import server

from scripts.local_services import listen


@pytest.fixture(scope="session")
def live(schema):
    with (
        pytest.MonkeyPatch.context() as monkeypatch,
        listen(app) as backend,
        listen(server.app) as mcp,
    ):
        monkeypatch.setattr(server.config, "commerce_url", backend)
        monkeypatch.setattr(settings, "mcp_url", mcp + "/mcp")
        yield backend, mcp + "/mcp"


def test_live(live):
    backend, mcp = live
    with httpx.Client(trust_env=False) as client:
        assert client.post(mcp).status_code == 401
        token = client.post(
            backend + "/api/eval/token",
            json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 500},
        ).json()["token"]
    asyncio.run(exercise(mcp, token))


async def exercise(mcp, token):
    async with httpx.AsyncClient(
        headers={"Authorization": "Bearer " + token}, trust_env=False
    ) as http:
        async with (
            streamable_http_client(mcp, http_client=http) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            await session.initialize()
            tools = (await session.list_tools()).tools
            assert len(tools) == 8 and all(t.inputSchema and t.outputSchema for t in tools)

            async def invoke(name, **kwargs):
                result = await session.call_tool(name, kwargs)
                assert not result.isError, result.content
                return result.structuredContent

            assert (await invoke("search_restaurants", query="dosa"))["restaurants"]
            assert (await invoke("get_menu", restaurant_id="R001"))["dishes"]
            assert (await session.call_tool("add_to_cart", {"dish_id": "D0002"})).isError
            await invoke("add_to_cart", dish_id="D0001")
            assert (await invoke("view_cart"))["total"] == 343
            assert (await session.call_tool("place_order", {"confirmation_id": "invalid"})).isError
            preview = await invoke("preview_order")
            order = (await invoke("place_order", confirmation_id=preview["confirmation_id"]))[
                "order"
            ]
            assert (await invoke("track_order", order_id=order["order_id"]))["status"] == "PLACED"
            assert (await invoke("cancel_order", order_id=order["order_id"]))[
                "status"
            ] == "CANCELLED"


def test_genie_mcp_outage_and_recovery(live, monkeypatch):
    from app.agent.chat import Chat, events, start_turn
    from app.auth import digest, valid_token
    from app.db import Session

    with httpx.Client(base_url=live[0], trust_env=False) as client:
        token = client.post(
            "/api/eval/token", json={"diet": "nonveg", "allergens": ["peanut"], "city": "Pune"}
        ).json()["token"]
    with Session.begin() as db:
        uid = valid_token(db, digest(token)).user_id

    async def talk():
        cid = None

        async def send(text):
            nonlocal cid
            turn = start_turn(uid, Chat(message=text, conversation_id=cid))
            cid = turn[0]
            return [e async for e in events(turn, text)]

        monkeypatch.setattr(settings, "mcp_url", "http://127.0.0.1:0/mcp")
        greeting = await send("Hello!")
        assert [e["event"] for e in greeting] == ["conversation", "text_delta", "reply", "done"]
        assert greeting[-2]["text"].startswith("Hi!")
        offline = await asyncio.wait_for(send("show my cart"), timeout=5)
        assert offline[-1]["event"] == "error"
        assert "ordering service" in offline[-1]["message"]
        assert not any(e["event"] == "tool_start" for e in offline)
        monkeypatch.setattr(settings, "mcp_url", live[1])
        recovered = await send("show my cart")
        assert recovered[-2]["kind"] == "cart"
        assert any(e.get("name") == "view_cart" and e.get("success") for e in recovered)

    asyncio.run(talk())


def test_genie(live, monkeypatch):
    import json

    from app import auth
    from app.db import Session

    backend, _ = live
    with httpx.Client(base_url=backend, trust_env=False, timeout=20) as c:
        token = c.post(
            "/api/eval/token",
            json={"diet": "veg", "allergens": [], "city": "Bengaluru", "budget": 1500},
        ).json()["token"]
        with Session.begin() as db:
            uid = auth.valid_token(db, auth.digest(token)).user_id
        monkeypatch.setattr(auth, "web_user", lambda db, raw: uid)
        cid = None

        def send(message):
            nonlocal cid
            r = c.post(
                "/api/chat",
                headers={"Authorization": "Bearer local"},
                json={"conversation_id": cid, "message": message},
            )
            assert r.is_success and "confirmation_id" not in r.text, r.text
            data = [
                json.loads(line[6:]) for line in r.text.splitlines() if line.startswith("data: ")
            ]
            cid = data[0]["conversation_id"]
            assert data[-1]["event"] == "done", data
            return data[-2]["kind"], data

        assert send("make it two")[0] == "clarify"
        assert send("yes")[0] == "clarify"
        kind, data = send("Order spicy Kadai Paneer")
        assert kind == "preview", data
        kind, data = send("Make it two")
        assert (
            kind == "preview"
            and next(e for e in data if e["event"] == "preview")["cart"]["items"][0]["quantity"]
            == 2
        )
        kind, data = send("Swap the paneer for something less spicy")
        assert kind == "preview", data
        assert send("yes")[0] == "placed"
        assert send("yes")[0] == "clarify"
        assert send("track my order")[0] == "tracked"
        assert send("cancel my order")[0] == "clarify"
        assert send("yes")[0] == "cancelled"


@pytest.mark.parametrize(
    ("messages", "expected"),
    [
        (
            ["Order spicy Kadai Paneer", "yes but remove the paneer", "yes"],
            ["preview", "message", "clarify"],
        ),
        (["Order spicy Kadai Paneer", "no", "yes"], ["preview", "message", "clarify"]),
        (["Order spicy Kadai Paneer", "hello", "yes"], ["preview", "message", "clarify"]),
        (["Find a dosa", "add it", "make it two"], ["suggestion", "preview", "preview"]),
        (["Find a dosa", "make it two"], ["suggestion", "preview"]),
        (
            ["order spicy Kadai Paneer", "make it 12", "yes", "yes"],
            ["preview", "preview", "preview", "placed"],
        ),
        (
            ["Order spicy Kadai Paneer", "make it four", "yes", "yes"],
            ["preview", "preview", "preview", "placed"],
        ),
        (["I am allergic to dairy", "order Kadai Paneer"], ["clarify", "unavailable"]),
        (["order Kadai Paneer under 300", "make it two", "yes"], ["preview", "blocked", "clarify"]),
        (
            ["order Kadai Paneer", "order dosa", "no", "yes"],
            ["preview", "clarify", "message", "clarify"],
        ),
        (["yes", "checkout"], ["clarify", "blocked"]),
    ],
)
def test_dialogue(live, messages, expected):
    from app.agent.chat import Chat, events, start_turn
    from app.auth import digest, valid_token
    from app.db import Session

    with httpx.Client(base_url=live[0], trust_env=False) as client:
        token = client.post(
            "/api/eval/token", json={"diet": "veg", "allergens": [], "city": "Bengaluru"}
        ).json()["token"]
    with Session.begin() as db:
        uid = valid_token(db, digest(token)).user_id

    async def talk():
        cid = None
        for msg, kind in zip(messages, expected, strict=True):
            turn = start_turn(uid, Chat(message=msg, conversation_id=cid))
            cid = turn[0]
            trace = [event async for event in events(turn, msg)]
            assert trace[-2]["kind"] == kind, (msg, trace)
            if msg != "yes":
                assert not any(e.get("name") == "place_order" for e in trace)

    asyncio.run(talk())
