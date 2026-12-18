from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)


def test_ai_health() -> None:
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "inventrix-ai"
    assert body["status"] == "healthy"
    assert "capabilities" in body
