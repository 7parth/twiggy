"""Terminal client for a disposable local identity on a running development stack."""

import asyncio

import httpx
from app.agent.chat import Chat, events, start_turn
from app.auth import digest, valid_token
from app.db import Session


async def main():
    async with httpx.AsyncClient(base_url="http://127.0.0.1:8000", trust_env=False) as client:
        response = await client.post(
            "/api/eval/token",
            json={"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500},
        )
        response.raise_for_status()
    with Session.begin() as db:
        uid = valid_token(db, digest(response.json()["token"])).user_id
    print("Bengaluru · vegetarian · no peanuts · ₹500 default budget. Empty message exits.")
    cid = None
    while True:
        try:
            question = input("You > ").strip()
        except EOFError:
            break
        if not question:
            break
        turn = start_turn(uid, Chat(message=question, conversation_id=cid))
        cid = turn[0]
        async for e in events(turn, question):
            if e["event"] == "tool_start":
                print("  •", e["name"])
            elif e["event"] == "reply":
                print("Genie >", e["text"])
            elif e["event"] == "error":
                print(e["message"])


if __name__ == "__main__":
    asyncio.run(main())
