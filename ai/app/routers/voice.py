import json
from datetime import datetime, timezone
import httpx
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.config import settings
from app.main import verify_internal_key

router = APIRouter(
    prefix="/voice",
    tags=["voice-procurement"],
    dependencies=[Depends(verify_internal_key)],
)


class SupplierCallRequest(BaseModel):
    supplier_name: str
    phone_number: str = ""
    product_name: str
    product_sku: str
    requested_qty: int = Field(ge=1)
    call_purpose: str = "PURCHASE_QUOTE"
    po_number: str | None = None
    reference_unit_price: float | None = None
    reference_moq: int = 1
    reference_lead_days: int = 7
    company_name: str = "INVENTRIX Warehouse Operations"


class TranscriptTurn(BaseModel):
    speaker: str
    text: str
    timestamp: str


class ExtractedQuotation(BaseModel):
    supplier_name: str
    product_sku: str
    available_qty: int
    unit_price: float
    currency: str = "USD"
    moq: int
    delivery_days: int
    additional_charges: float = 0.0
    validity_days: int = 7
    call_outcome: str = "QUOTED"


class CallResponse(BaseModel):
    provider: str
    ai_model: str
    is_simulated: bool
    status: str
    duration_seconds: int
    turns: list[TranscriptTurn]
    raw_text: str
    quotation: ExtractedQuotation


class LiveTurnRequest(BaseModel):
    supplier_name: str
    product_name: str
    product_sku: str
    requested_qty: int = Field(ge=1)
    call_purpose: str = "PURCHASE_QUOTE"
    po_number: str | None = None
    history: list[TranscriptTurn] = Field(default_factory=list)
    supplier_utterance: str


class LiveTurnResponse(BaseModel):
    ai_reply: str
    is_complete: bool
    ai_model: str
    quotation: ExtractedQuotation | None = None


def _build_simulation_prompt(req: SupplierCallRequest) -> str:
    if req.call_purpose == "DELIVERY_FOLLOWUP":
        return f"""
You are simulating a realistic B2B delivery follow-up call between an AI Procurement Assistant (INVENTRIX) and a Supplier ({req.supplier_name}).
Purchase Order: {req.po_number or 'PO-ACTIVE'}
Product: {req.product_name} (SKU: {req.product_sku}), Ordered Qty: {req.requested_qty}.

Return ONLY valid JSON:
{{
  "turns": [
    {{"speaker": "AI_AGENT", "text": "..."}},
    {{"speaker": "SUPPLIER", "text": "..."}},
    {{"speaker": "AI_AGENT", "text": "..."}},
    {{"speaker": "SUPPLIER", "text": "..."}}
  ],
  "quotation": {{
    "available_qty": {req.requested_qty},
    "unit_price": {req.reference_unit_price or 0},
    "currency": "USD",
    "moq": 1,
    "delivery_days": <int remaining days>,
    "additional_charges": 0.0,
    "validity_days": 7,
    "call_outcome": "IN_TRANSIT"
  }}
}}
"""
    return f"""
You are simulating a realistic B2B procurement call between an AI Procurement Assistant (INVENTRIX) and a Supplier ({req.supplier_name}).
Product: {req.product_name} (SKU: {req.product_sku})
Requested quantity: {req.requested_qty}
Reference catalog price: {req.reference_unit_price or 'unknown'} USD, Reference MOQ: {req.reference_moq}, Reference lead time: {req.reference_lead_days} days.

Return ONLY valid JSON:
{{
  "turns": [
    {{"speaker": "AI_AGENT", "text": "..."}},
    {{"speaker": "SUPPLIER", "text": "..."}},
    {{"speaker": "AI_AGENT", "text": "..."}},
    {{"speaker": "SUPPLIER", "text": "..."}}
  ],
  "quotation": {{
    "available_qty": <int>,
    "unit_price": <float>,
    "currency": "USD",
    "moq": <int>,
    "delivery_days": <int>,
    "additional_charges": <float>,
    "validity_days": <int>,
    "call_outcome": "QUOTED"
  }}
}}
"""


def _parse_ai_call_json(raw: str, req: SupplierCallRequest, model_label: str) -> CallResponse:
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`").removeprefix("json").strip()
    data = json.loads(cleaned)
    now = datetime.now(timezone.utc).isoformat()
    turns = [
        TranscriptTurn(speaker=t["speaker"], text=t["text"], timestamp=now)
        for t in data["turns"]
    ]
    q = data["quotation"]
    return CallResponse(
        provider="simulator",
        ai_model=model_label,
        is_simulated=True,
        status="SIMULATED",
        duration_seconds=45,
        turns=turns,
        raw_text="\n".join(f"[{t.speaker}] {t.text}" for t in turns),
        quotation=ExtractedQuotation(
            supplier_name=req.supplier_name,
            product_sku=req.product_sku,
            available_qty=int(q["available_qty"]),
            unit_price=float(q["unit_price"]),
            currency=str(q.get("currency", "USD")),
            moq=int(q["moq"]),
            delivery_days=int(q["delivery_days"]),
            additional_charges=float(q.get("additional_charges", 0.0)),
            validity_days=int(q.get("validity_days", 7)),
            call_outcome=str(q.get("call_outcome", "QUOTED")),
        ),
    )


def _call_llm_json(system_prompt: str, user_prompt: str) -> tuple[str, str] | None:
    if settings.groq_api_key:
        try:
            res = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.groq_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.groq_text_model,
                    "reasoning_effort": "low",
                    "temperature": 0.2,
                    "response_format": {"type": "json_object"},
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": user_prompt},
                    ],
                },
                timeout=15.0,
            )
            res.raise_for_status()
            return res.json()["choices"][0]["message"]["content"], f"groq/{settings.groq_text_model}"
        except Exception:
            pass

    if settings.gemini_api_key:
        try:
            res = httpx.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{settings.gemini_vision_model}:generateContent?key={settings.gemini_api_key}",
                json={
                    "contents": [{"parts": [{"text": f"{system_prompt}\n\n{user_prompt}"}]}],
                    "generationConfig": {"temperature": 0.2},
                },
                timeout=15.0,
            )
            res.raise_for_status()
            return res.json()["candidates"][0]["content"]["parts"][0]["text"], f"gemini/{settings.gemini_vision_model}"
        except Exception:
            pass

    return None


def _build_deterministic_simulation(req: SupplierCallRequest) -> CallResponse:
    now = datetime.now(timezone.utc).isoformat()
    base_price = round(req.reference_unit_price or 24.5, 2)
    avail_qty = max(req.requested_qty, req.reference_moq)
    delivery_days = max(1, req.reference_lead_days)
    moq = max(1, req.reference_moq)

    if req.call_purpose == "DELIVERY_FOLLOWUP":
        po_ref = req.po_number or "active purchase order"
        turns = [
            TranscriptTurn(
                speaker="AI_AGENT",
                text=(
                    f"Hello, this is INVENTRIX calling on behalf of {req.company_name} to follow up "
                    f"on Purchase Order {po_ref} for {req.requested_qty} units of {req.product_name} "
                    f"(SKU: {req.product_sku}). Could you confirm the dispatch status and expected arrival date?"
                ),
                timestamp=now,
            ),
            TranscriptTurn(
                speaker="SUPPLIER",
                text=(
                    f"Hi, {req.supplier_name} here. Order {po_ref} has been dispatched and is in transit. "
                    f"It is expected to arrive at your warehouse in {delivery_days} business days."
                ),
                timestamp=now,
            ),
        ]
        return CallResponse(
            provider="simulator",
            ai_model="deterministic-fallback",
            is_simulated=True,
            status="SIMULATED",
            duration_seconds=32,
            turns=turns,
            raw_text="\n".join(f"[{t.speaker}] {t.text}" for t in turns),
            quotation=ExtractedQuotation(
                supplier_name=req.supplier_name,
                product_sku=req.product_sku,
                available_qty=req.requested_qty,
                unit_price=base_price,
                currency="USD",
                moq=1,
                delivery_days=delivery_days,
                additional_charges=0.0,
                validity_days=7,
                call_outcome="IN_TRANSIT",
            ),
        )

    turns = [
        TranscriptTurn(
            speaker="AI_AGENT",
            text=(
                f"Hello, this is INVENTRIX calling on behalf of {req.company_name}. "
                f"We are looking to procure {req.requested_qty} units of {req.product_name} "
                f"(SKU: {req.product_sku}). Could you confirm available quantity, unit price, "
                f"MOQ, and delivery timeline?"
            ),
            timestamp=now,
        ),
        TranscriptTurn(
            speaker="SUPPLIER",
            text=(
                f"Hi, {req.supplier_name} here. We have {avail_qty} units in stock at "
                f"${base_price:.2f} USD per unit, MOQ {moq}, delivery in {delivery_days} business days."
            ),
            timestamp=now,
        ),
    ]
    return CallResponse(
        provider="simulator",
        ai_model="deterministic-fallback",
        is_simulated=True,
        status="SIMULATED",
        duration_seconds=38,
        turns=turns,
        raw_text="\n".join(f"[{t.speaker}] {t.text}" for t in turns),
        quotation=ExtractedQuotation(
            supplier_name=req.supplier_name,
            product_sku=req.product_sku,
            available_qty=avail_qty,
            unit_price=base_price,
            currency="USD",
            moq=moq,
            delivery_days=delivery_days,
            additional_charges=0.0,
            validity_days=7,
            call_outcome="QUOTED",
        ),
    )


@router.post("/initiate-call", response_model=CallResponse)
def initiate_supplier_call(payload: SupplierCallRequest) -> CallResponse:
    llm_res = _call_llm_json(
        "You output strictly valid JSON for B2B supplier call transcripts and structured quotations.",
        _build_simulation_prompt(payload),
    )
    if llm_res is not None:
        raw_json, model_label = llm_res
        try:
            return _parse_ai_call_json(raw_json, payload, model_label)
        except Exception:
            pass
    return _build_deterministic_simulation(payload)


@router.post("/live-turn", response_model=LiveTurnResponse)
def process_live_voice_turn(payload: LiveTurnRequest) -> LiveTurnResponse:
    transcript_lines = "\n".join(f"[{t.speaker}] {t.text}" for t in payload.history)
    user_prompt = f"""
Supplier: {payload.supplier_name}
Product: {payload.product_name} (SKU: {payload.product_sku})
Requested Qty: {payload.requested_qty}
Call Purpose: {payload.call_purpose} (PO: {payload.po_number or 'N/A'})

Conversation so far:
{transcript_lines}
[SUPPLIER] {payload.supplier_utterance}

Decide your next spoken response (under 30 words, natural phone tone).
If you have enough info (quantity, unit price, delivery days; or dispatch status/ETA for follow-up), set is_complete=true and fill quotation JSON; otherwise set is_complete=false and ask for the missing details.

Return ONLY valid JSON:
{{
  "ai_reply": "...",
  "is_complete": true/false,
  "quotation": null or {{
    "available_qty": <int>,
    "unit_price": <float>,
    "currency": "USD",
    "moq": <int>,
    "delivery_days": <int>,
    "additional_charges": <float>,
    "validity_days": 7,
    "call_outcome": "QUOTED"
  }}
}}
"""
    llm_res = _call_llm_json(
        "You are INVENTRIX, a polite B2B procurement voice agent. Output strictly valid JSON.",
        user_prompt,
    )
    if llm_res is not None:
        raw_json, model_label = llm_res
        try:
            cleaned = raw_json.strip().strip("`").removeprefix("json").strip()
            data = json.loads(cleaned)
            q = data.get("quotation")
            extracted = (
                ExtractedQuotation(
                    supplier_name=payload.supplier_name,
                    product_sku=payload.product_sku,
                    available_qty=int(q.get("available_qty", payload.requested_qty)),
                    unit_price=float(q.get("unit_price", 0)),
                    currency=str(q.get("currency", "USD")),
                    moq=int(q.get("moq", 1)),
                    delivery_days=int(q.get("delivery_days", 7)),
                    additional_charges=float(q.get("additional_charges", 0.0)),
                    validity_days=int(q.get("validity_days", 7)),
                    call_outcome=str(q.get("call_outcome", "QUOTED")),
                )
                if q
                else None
            )
            return LiveTurnResponse(
                ai_reply=str(data["ai_reply"]),
                is_complete=bool(data.get("is_complete", False)),
                ai_model=model_label,
                quotation=extracted,
            )
        except Exception:
            pass

    return LiveTurnResponse(
        ai_reply="Thank you for confirming those details. Our procurement manager will review and finalize the order shortly. Goodbye.",
        is_complete=True,
        ai_model="deterministic-fallback",
        quotation=ExtractedQuotation(
            supplier_name=payload.supplier_name,
            product_sku=payload.product_sku,
            available_qty=payload.requested_qty,
            unit_price=24.5,
            currency="USD",
            moq=1,
            delivery_days=5,
            additional_charges=0.0,
            validity_days=7,
            call_outcome="QUOTED",
        ),
    )
