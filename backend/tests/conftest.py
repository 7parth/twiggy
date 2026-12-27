import os

from dotenv import load_dotenv
from sqlalchemy.engine import make_url

load_dotenv()
url = os.environ.get("TEST_DATABASE_URL")
if not url or not (make_url(url).database or "").endswith("_test"):
    raise RuntimeError("Use a dedicated TEST_DATABASE_URL ending in _test")
os.environ["DATABASE_URL"] = url
os.environ["SERVICE_SECRET"] = "test-internal-" + "a" * 32
os.environ["DELEGATION_SECRET"] = "test-delegation-" + "b" * 32
os.environ["GROQ_API_KEY"] = ""
os.environ["GOOGLE_API_KEY"] = ""
os.environ["SARVAM_API_KEY"] = ""
os.environ["NVIDIA_API_KEY"] = ""

import pytest  # noqa: E402
from alembic import command, config  # noqa: E402
from app.auth import digest  # noqa: E402
from app.db import Session  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session", autouse=True)
def schema():
    command.upgrade(config.Config("alembic.ini"), "head")
    with Session.begin() as db:
        assert seed(db) == {"restaurants": 120, "dishes": 3000, "cities": 6}


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def user(client):
    def create(**kwargs):
        profile = {"diet": "veg", "city": "Bengaluru", "budget": 500, "allergens": []} | kwargs
        token = client.post("/api/eval/token", json=profile).json()["token"]
        response = client.post(
            "/api/internal/exchange",
            headers={"x-service-key": os.environ["SERVICE_SECRET"], "fingerprint": digest(token)},
        )
        return {"Authorization": "Bearer " + response.json()["access_token"]}

    return create
