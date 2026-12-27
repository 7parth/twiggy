import asyncio
import json
import logging
from datetime import timedelta

from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import Field
from sqlalchemy import select

from ..auth import Web, fail, issue, profile_dict
from ..contracts import Schema
from ..db import Session, utcnow
from ..models import Conversation, Message, Token
from .gateway import MCPUnavailable, connection
from .graph import graph

router = APIRouter(prefix="/api")


class Chat(Schema):
    message: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = Field(default=None, max_length=64)


def start_turn(uid, request):
    """Take a short lease without holding a database connection during network calls."""
    with Session.begin() as db:
        profile_dict(db, uid)
        if request.conversation_id:
            thread = db.scalar(
                select(Conversation)
                .filter_by(id=request.conversation_id, user_id=uid)
                .with_for_update()
            )
            if not thread:
                fail("CONVERSATION_NOT_FOUND", 404)
        else:
            thread = Conversation(user_id=uid)
            db.add(thread)
            db.flush()
        memory = thread.state.copy()
        if memory.pop("busy_until", 0) > utcnow().timestamp():
            fail("TURN_IN_PROGRESS")
        thread.revision += 1
        thread.state = memory | {"busy_until": utcnow().timestamp() + 120}
        recent = db.scalars(
            select(Message)
            .filter_by(conversation_id=thread.id)
            .order_by(Message.id.desc())
            .limit(8)
        )
        history = [{"role": m.role, "content": m.content} for m in recent][::-1]
        token, tid = issue(db, uid, "chat", timedelta(minutes=2))
        return thread.id, thread.revision, history, memory, token, tid


def finish_turn(cid, revision, tid, memory, text, reply):
    with Session.begin() as db:
        token = db.scalar(select(Token).filter_by(id=tid))
        if token:
            db.delete(token)
        thread = db.get(Conversation, cid, with_for_update=True)
        if thread.revision == revision:
            thread.state = memory
            if reply:
                db.add_all(
                    [
                        Message(conversation_id=cid, role="user", content=text),
                        Message(conversation_id=cid, role="assistant", content=reply),
                    ]
                )


async def events(turn, text):
    cid, revision, history, memory, token, tid = turn
    result = None
    error = "Connection interrupted. Check your cart and orders before retrying."
    try:
        yield {"event": "conversation", "conversation_id": cid}
        inputs = {
            "text": text,
            "history": history,
            "memory": memory,
            "open_gateway": lambda: connection(token),
        }
        async for mode, data in graph.astream(inputs, stream_mode=["custom", "values"]):
            if mode == "custom":
                yield data
            else:
                result = data
    except MCPUnavailable as exc:
        cause = exc.__cause__
        while isinstance(cause, BaseExceptionGroup):
            cause = cause.exceptions[0]
        logging.getLogger(__name__).warning(
            "Genie MCP handshake failed (%s). Check MCP_URL and the MCP service.",
            type(cause).__name__,
        )
        error = "I couldn’t reach the ordering service. No changes were made. Please try again."
        result = None
    except Exception as exc:
        logging.getLogger(__name__).error("Genie turn failed (%s)", type(exc).__name__)
        result = None
    finally:
        reply = result.get("reply") if result else None
        # On an interrupted turn never carry an old approval forward.
        memory = result["memory"] if reply else {k: v for k, v in memory.items() if k != "pending"}
        await asyncio.to_thread(finish_turn, cid, revision, tid, memory, text, reply)
    if not reply:
        yield {"event": "error", "message": error}
        return
    yield {"event": "text_delta", "text": reply}
    yield {"event": "reply", "kind": result["kind"], "text": reply}
    yield {"event": "done"}


@router.post("/chat")
def chat(body: Chat, uid: Web):
    turn = start_turn(uid, body)

    async def stream():
        async for data in events(turn, body.message):
            yield f"event: {data['event']}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
