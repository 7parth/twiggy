from datetime import datetime, timezone

from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.orm import sessionmaker

from .config import settings


def utcnow():
    return datetime.now(timezone.utc)


url = make_url(settings.database_url.get_secret_value()).set(drivername="postgresql+psycopg")
# PgBouncer transaction pooling on Neon does not support persistent prepared statements.
connect_args = {"prepare_threshold": None} if "-pooler." in (url.host or "") else {}
engine = create_engine(url, pool_pre_ping=True, hide_parameters=True, connect_args=connect_args)
Session = sessionmaker(engine, expire_on_commit=False)


def database():
    with Session.begin() as session:
        yield session
