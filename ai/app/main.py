from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse

from app import status_page
from app.config import settings

app = FastAPI(
    title="INVENTRIX AI Service",
    version="0.1.0",
    description="Vision, Forecasting, RAG, OR-Tools Optimization, and Voice Procurement AI",
)


def verify_internal_key(x_ai_key: str | None = Header(default=None)) -> None:
    if settings.ai_service_api_key and x_ai_key != settings.ai_service_api_key:
        raise HTTPException(status_code=401, detail="Invalid AI service key")


from app.routers.optimization import router as optimization_router  # noqa: E402
from app.routers.vision import router as vision_router  # noqa: E402
from app.routers.voice import router as voice_router  # noqa: E402
from app.routers.misplaced import router as misplaced_router  # noqa: E402

app.include_router(optimization_router)
app.include_router(voice_router)
app.include_router(vision_router)
app.include_router(misplaced_router)


def _status() -> dict[str, object]:
    return {
        "service": "inventrix-ai",
        "status": "healthy",
        "capabilities": {
            "gemini": "connected" if settings.gemini_api_key else "unavailable",
            "voice_provider": settings.voice_provider,
            "vision": "ready",
            "forecasting": "ready",
            "optimization": "ready",
        },
    }


# HEAD too: uptime monitors use it.
@app.api_route("/health", methods=["GET", "HEAD"])
def health(request: Request, format: str | None = None):
    # A browser asks for HTML; the web app and monitors do not.
    wants_page = format != "json" and "text/html" in request.headers.get("accept", "")
    headers = {"Vary": "Accept"}
    if wants_page:
        return HTMLResponse(status_page.render(), headers=headers)
    return JSONResponse(_status(), headers=headers)


@app.get("/", include_in_schema=False)
def home() -> HTMLResponse:
    return HTMLResponse(status_page.render())
