from contextlib import asynccontextmanager

import httpx
from langgraph.config import get_stream_writer
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client

from ..config import settings


class ToolRejected(Exception):
    pass


@asynccontextmanager
async def connection(token):
    async with httpx.AsyncClient(
        headers={"Authorization": "Bearer " + token}, timeout=15, trust_env=False
    ) as http:
        async with (
            streamable_http_client(settings.mcp_url, http_client=http) as (read, write, _),
            ClientSession(read, write) as session,
        ):
            await session.initialize()
            yield Gateway(session)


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
