from alembic import context
from app.config import settings
from app.db import engine as pooled_engine
from app.db import url as pooled_url
from app.models import Base
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url


def migration_engine():
    raw_direct = settings.database_url_unpooled
    if raw_direct:
        direct_url = make_url(raw_direct.get_secret_value()).set(drivername="postgresql+psycopg")
        # Only use DATABASE_URL_UNPOOLED when it targets the same DB as DATABASE_URL
        # (so pytest/evals overriding DATABASE_URL to *_test never migrate production).
        same_host = (pooled_url.host or "").replace("-pooler.", ".") == (direct_url.host or "")
        if same_host and pooled_url.database == direct_url.database:
            return create_engine(direct_url, pool_pre_ping=True, hide_parameters=True), True
    return pooled_engine, False


target_engine, owns_engine = migration_engine()
try:
    with target_engine.connect() as connection:
        context.configure(connection=connection, target_metadata=Base.metadata)
        with context.begin_transaction():
            context.run_migrations()
finally:
    if owns_engine:
        target_engine.dispose()
