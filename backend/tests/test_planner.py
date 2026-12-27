import asyncio

import httpx
import pytest
from app.agent.planner import plan, restrictions
from app.config import settings
from pydantic import SecretStr


def test_provider_fallback(monkeypatch):
    calls = []
    seen_headers = {}
    for key in ("groq", "google", "sarvam", "nvidia"):
        monkeypatch.setattr(settings, key + "_api_key", SecretStr("fake-" + key))
        monkeypatch.setattr(settings, key + "_model", "model-" + key)

    async def fake(self, url, **kwargs):
        calls.append(url)
        seen_headers[url] = kwargs.get("headers") or {}
        req = httpx.Request("POST", url)
        if len(calls) < 4:
            return httpx.Response(429, request=req)
        function = {
            "name": "plan",
            "arguments": '{"action":"order","query":"paneer","constraints":{"max_total":999}}',
        }
        return httpx.Response(
            200,
            request=req,
            json={"choices": [{"message": {"tool_calls": [{"function": function}]}}]},
        )

    monkeypatch.setattr(httpx.AsyncClient, "post", fake)
    result, usage = asyncio.run(plan("paneer under ₹300 without peanuts", []))
    assert len(calls) == 4
    assert [u["provider"] for u in usage] == ["groq", "google", "sarvam", "nvidia"]
    assert all(u.get("failed") for u in usage[:3]) and not usage[3].get("failed")
    assert seen_headers["https://api.sarvam.ai/v2/chat/completions"] == {
        "api-subscription-key": "fake-sarvam"
    }
    assert result.constraints.max_total == 299 and result.constraints.allergens == ["peanut"]


@pytest.mark.parametrize(
    ("text", "budget", "eta"),
    [
        ("under 30 minutes", None, 30),
        ("within 300", 300, None),
        ("under ₹2,000 in 20 minutes", 1999, 20),
    ],
)
def test_constraints(text, budget, eta):
    parsed = restrictions(text)
    assert parsed.max_total == budget and parsed.max_eta == eta
