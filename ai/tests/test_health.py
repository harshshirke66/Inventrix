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


def test_health_shows_a_page_to_browsers() -> None:
    res = client.get("/health", headers={"accept": "text/html,*/*"})
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/html")
    assert "The AI service is running" in res.text
    raw = client.get("/health?format=json", headers={"accept": "text/html"})
    assert raw.json()["service"] == "inventrix-ai"
    assert client.head("/health").status_code == 200
