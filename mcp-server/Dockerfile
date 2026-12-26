FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
ENV PATH="/srv/.venv/bin:$PATH" PYTHONPATH="/srv/backend:/srv/mcp-server/src" PYTHONDONTWRITEBYTECODE=1
COPY backend/app/__init__.py backend/app/contracts.py backend/app/
COPY mcp-server/src mcp-server/src
USER 10001
EXPOSE 8001
CMD ["uvicorn","twiggy_mcp.server:app","--host","0.0.0.0","--port","8001"]
