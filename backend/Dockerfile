FROM python:3.11-slim
COPY --from=ghcr.io/astral-sh/uv:0.11.21 /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
ENV PATH="/srv/.venv/bin:$PATH" PYTHONPATH="/srv/backend" PYTHONDONTWRITEBYTECODE=1
COPY alembic.ini ./
COPY backend/app backend/app
COPY backend/migrations backend/migrations
COPY twiggy_genie_v1/*.json twiggy_genie_v1/
USER 10001
EXPOSE 8000
CMD ["uvicorn","app.main:app","--host","0.0.0.0","--port","8000"]
