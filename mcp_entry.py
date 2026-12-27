"""Vercel entrypoint for the stateless Twiggy MCP ASGI service."""

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
for path in (ROOT / "backend", ROOT / "mcp-server" / "src"):
    text = str(path)
    if text not in sys.path:
        sys.path.insert(0, text)

from twiggy_mcp.server import app  # noqa: E402, F401
