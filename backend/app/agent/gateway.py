import asyncio
import os
from contextlib import asynccontextmanager

import httpx
from langgraph.config import get_stream_writer
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from ..config import settings


class ToolRejected(Exception):
    pass


class MCPUnavailable(Exception):
    """The initial handshake failed before any tool request was sent."""


_INITIAL_MCP_URL = settings.mcp_url


def resolve_mcp_url() -> str:
    # Read runtime-injected MCP_URL binding on Vercel while keeping
    # monkeypatch.setattr(settings, "mcp_url", ...) working in tests/evals.
    raw = (
        settings.mcp_url
        if settings.mcp_url != _INITIAL_MCP_URL
        else (os.getenv("MCP_URL") or settings.mcp_url)
    ).rstrip("/")
    return raw if raw.endswith("/mcp") else f"{raw}/mcp"


@asynccontextmanager
async def connection(token):
    initialized = False
    try:
        async with (
            httpx.AsyncClient(
                headers={"Authorization": "Bearer " + token}, timeout=25, trust_env=False
            ) as http,
            streamable_http_client(resolve_mcp_url(), http_client=http) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            async with asyncio.timeout(25):
                await session.initialize()
            initialized = True
            yield Gateway(session)
    except Exception as exc:
        # Task groups can wrap handshake failures in an ExceptionGroup on exit.
        # Once connected, a mutation may have reached commerce. Never replay it.
        if initialized:
            raise
        raise MCPUnavailable from exc


class Gateway:
    def __init__(self, session):
        self.session = session

    async def call(self, tool, **args):
        emit = get_stream_writer()
        emit({"event": "tool_start", "name": tool})
        result = await self.session.call_tool(tool, args)
        emit({"event": "tool_end", "name": tool, "success": not result.isError})
        if result.isError:
            raise ToolRejected(result.content[0].text)
        return result.structuredContent
