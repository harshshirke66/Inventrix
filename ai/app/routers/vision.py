import json
import logging

import httpx
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.config import settings
from app.main import verify_internal_key

router = APIRouter(
    prefix="/vision",
    tags=["vision"],
    dependencies=[Depends(verify_internal_key)],
)

logger = logging.getLogger(__name__)

LAYOUT_PROMPT = """
You are given either a floor plan / blueprint of one warehouse, or photos of its interior.
Reproduce it as a top-down layout, as faithful to the input as possible.

Return ONLY JSON:
{
  "view": "plan" | "photo",
  "floor": [x1, y1, x2, y2],
  "aspect": <floor width divided by floor depth>,
  "elements": [
    {"type": "<type>", "box": [x1, y1, x2, y2], "name": "<short name>",
     "shelves": <shelf levels>, "bins": <positions per shelf>}
  ],
  "notes": "<one or two sentences on what was estimated or unclear>"
}

Coordinates:
- Every box is [left, top, right, bottom], each from 0 to 1000.
- "plan" (a drawing or blueprint): coordinates are relative to the WHOLE IMAGE, 1000 being its full
  width or height. Locate each item tightly where it is drawn. Do not rearrange, space evenly or
  straighten anything. "floor" is the box of the building's outer walls.
- "photo": coordinates are on your estimated top-down plan, "floor" is [0, 0, 1000, 1000] and
  "aspect" is your estimate of the real floor.

Types:
- "rack": one shelving unit or one continuous rack row.
- "pallet": one marked area or row of pallets or boxes standing on the floor (staging, inspection).
  "bins" is the number of pallet positions in it and "shelves" is 1.
- "cold": fridge, freezer or cold room. "hazmat": hazardous storage. "high_value": caged storage.
- "conveyor": a conveyor belt. Use one box per straight section.
- "lane": a painted traffic lane or walkway. Use one thin box per straight section.
- "area": any other marked floor zone (work cell, clear area, caution area, crossing).
  Put its meaning from the legend in "name".
- "dock": a loading door. "office": one box per room. "entrance": a person door.
- "forklift", "worker", "extinguisher": one box for each one drawn or visible inside the walls.

Rules:
- Count carefully: one element for each separate item you can see, with no extras and none missing.
- Never turn a conveyor, lane, vehicle, person, extinguisher or legend into a rack.
- Ignore legend swatches, even when they look like one of the types.
- Ignore titles, legends, margins and trucks outside the walls.
- "shelves" and "bins" apply to storage types only. Estimate them if they are not visible.
"""


class LayoutImage(BaseModel):
    mime_type: str = Field(pattern=r"^(image/(jpeg|png|webp)|application/pdf)$")
    data: str = Field(min_length=1)


class LayoutRequest(BaseModel):
    images: list[LayoutImage] = Field(min_length=1, max_length=3)
    notes: str = Field(default="", max_length=500)


def _ask_groq(prompt: str, images: list[LayoutImage]) -> str:
    content: list[dict[str, object]] = [{"type": "text", "text": prompt}]
    content += [
        {"type": "image_url", "image_url": {"url": f"data:{i.mime_type};base64,{i.data}"}}
        for i in images
    ]
    res = httpx.post(
        "https://api.groq.com/openai/v1/chat/completions",
        headers={"Authorization": f"Bearer {settings.groq_api_key}"},
        json={
            "model": settings.groq_vision_model,
            "messages": [{"role": "user", "content": content}],
            "temperature": 0.1,
            "reasoning_effort": "none",
            "response_format": {"type": "json_object"},
            "max_completion_tokens": 8192,
        },
        timeout=35.0,
    )
    res.raise_for_status()
    return res.json()["choices"][0]["message"]["content"]


def _ask_gemini(prompt: str, images: list[LayoutImage]) -> str:
    parts: list[dict[str, object]] = [{"text": prompt}]
    parts += [{"inline_data": {"mime_type": i.mime_type, "data": i.data}} for i in images]
    res = httpx.post(
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{settings.gemini_vision_model}:generateContent",
        headers={"x-goog-api-key": settings.gemini_api_key},
        json={
            "contents": [{"parts": parts}],
            "generationConfig": {"temperature": 0.1, "responseMimeType": "application/json"},
        },
        timeout=45.0,
    )
    res.raise_for_status()
    return res.json()["candidates"][0]["content"]["parts"][0]["text"]


@router.post("/warehouse-layout")
def warehouse_layout(req: LayoutRequest) -> dict[str, object]:
    has_pdf = any(i.mime_type == "application/pdf" for i in req.images)
    providers = []
    if settings.groq_api_key and not has_pdf:
        providers.append((settings.groq_vision_model, _ask_groq))
    if settings.gemini_api_key:
        providers.append((settings.gemini_vision_model, _ask_gemini))

    if not providers:
        if has_pdf and settings.groq_api_key:
            raise HTTPException(
                status_code=422,
                detail="PDF needs a Gemini key. Upload a JPG or PNG screenshot of the blueprint.",
            )
        raise HTTPException(status_code=503, detail="No vision API key is configured")

    prompt = LAYOUT_PROMPT
    if req.notes:
        prompt += f"\nExtra information from the warehouse owner: {req.notes}\n"

    for model, ask in providers:
        try:
            layout = json.loads(ask(prompt, req.images))
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
            logger.warning("Vision model %s failed", model, exc_info=True)
            continue
        if isinstance(layout, dict) and isinstance(layout.get("elements"), list):
            return {"layout": layout, "model": model}

    raise HTTPException(status_code=502, detail="Vision model could not read the layout")
