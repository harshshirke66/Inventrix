import json
from datetime import datetime, timezone
from xml.sax.saxutils import escape
import httpx
from fastapi import APIRouter, Depends, Form, HTTPException, Response
from pydantic import BaseModel, Field

from app.config import settings
from app.main import verify_internal_key

router = APIRouter(prefix="/voice", tags=["voice-procurement"])


class SupplierCallRequest(BaseModel):
    supplier_name: str
    phone_number: str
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
    external_call_sid: str | None = None
    duration_seconds: int
    turns: list[TranscriptTurn]
    raw_text: str
    quotation: ExtractedQuotation


def _build_simulation_prompt(req: SupplierCallRequest) -> str:
    if req.call_purpose == "DELIVERY_FOLLOWUP":
        return f"""
You are simulating a realistic B2B delivery follow-up phone call between an AI Procurement Assistant (INVENTRIX) and a Supplier ({req.supplier_name}).
Purchase Order: {req.po_number or 'PO-ACTIVE'}
Product: {req.product_name} (SKU: {req.product_sku}), Ordered Qty: {req.requested_qty}.
Ask when the shipment will arrive, whether it has been dispatched, and if there are any delays.

Return ONLY valid JSON with:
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
    "delivery_days": <int remaining days until arrival>,
    "additional_charges": 0.0,
    "validity_days": 7,
    "call_outcome": "IN_TRANSIT"
  }}
}}
"""
    return f"""
You are simulating a realistic B2B procurement phone call between an AI Procurement Assistant (INVENTRIX) and a Supplier ({req.supplier_name}).
Product: {req.product_name} (SKU: {req.product_sku})
Requested quantity: {req.requested_qty}
Reference catalog price: {req.reference_unit_price or 'unknown'} USD, Reference MOQ: {req.reference_moq}, Reference lead time: {req.reference_lead_days} days.

Return ONLY valid JSON with:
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


def _try_groq_simulation(req: SupplierCallRequest) -> CallResponse | None:
    if not settings.groq_api_key:
        return None
    try:
        res = httpx.post(
            "https://api.groq.com/openai/v1/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.groq_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": "llama-3.3-70b-versatile",
                "temperature": 0.2,
                "response_format": {"type": "json_object"},
                "messages": [
                    {
                        "role": "system",
                        "content": "You output strictly valid JSON for B2B supplier call transcripts and structured quotations.",
                    },
                    {"role": "user", "content": _build_simulation_prompt(req)},
                ],
            },
            timeout=15.0,
        )
        res.raise_for_status()
        content = res.json()["choices"][0]["message"]["content"]
        return _parse_ai_call_json(content, req, "groq/llama-3.3-70b-versatile")
    except Exception:
        return None


def _try_gemini_simulation(req: SupplierCallRequest) -> CallResponse | None:
    if not settings.gemini_api_key:
        return None
    try:
        res = httpx.post(
            f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={settings.gemini_api_key}",
            json={
                "contents": [{"parts": [{"text": _build_simulation_prompt(req)}]}],
                "generationConfig": {"temperature": 0.2},
            },
            timeout=15.0,
        )
        res.raise_for_status()
        text = res.json()["candidates"][0]["content"]["parts"][0]["text"]
        return _parse_ai_call_json(text, req, "gemini/gemini-2.0-flash")
    except Exception:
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


@router.post(
    "/initiate-call",
    response_model=CallResponse,
    dependencies=[Depends(verify_internal_key)],
)
def initiate_supplier_call(payload: SupplierCallRequest) -> CallResponse:
    provider = settings.voice_provider.lower()
    if provider == "twilio":
        if not (
            settings.twilio_account_sid
            and settings.twilio_auth_token
            and settings.twilio_phone_number
            and settings.public_ai_url
        ):
            raise HTTPException(
                status_code=501,
                detail="Twilio credentials or PUBLIC_AI_URL not configured.",
            )
        twiml_url = (
            f"{settings.public_ai_url.rstrip('/')}/voice/twilio/twiml"
            f"?product={payload.product_name}&sku={payload.product_sku}"
            f"&qty={payload.requested_qty}&purpose={payload.call_purpose}&po={payload.po_number or ''}"
        )
        res = httpx.post(
            f"https://api.twilio.com/2010-04-01/Accounts/{settings.twilio_account_sid}/Calls.json",
            auth=(settings.twilio_account_sid, settings.twilio_auth_token),
            data={
                "To": payload.phone_number,
                "From": settings.twilio_phone_number,
                "Url": twiml_url,
            },
            timeout=15.0,
        )
        if res.status_code >= 400:
            raise HTTPException(status_code=502, detail=f"Twilio error: {res.text}")
        call_sid = res.json().get("sid")
        now = datetime.now(timezone.utc).isoformat()
        return CallResponse(
            provider="twilio",
            ai_model="groq" if settings.groq_api_key else "gemini",
            is_simulated=False,
            status="IN_PROGRESS",
            external_call_sid=call_sid,
            duration_seconds=0,
            turns=[
                TranscriptTurn(
                    speaker="SYSTEM",
                    text=f"Live Twilio call initiated to {payload.phone_number} (SID: {call_sid})",
                    timestamp=now,
                )
            ],
            raw_text=f"Live call initiated: {call_sid}",
            quotation=ExtractedQuotation(
                supplier_name=payload.supplier_name,
                product_sku=payload.product_sku,
                available_qty=0,
                unit_price=0.0,
                moq=1,
                delivery_days=0,
                call_outcome="IN_PROGRESS",
            ),
        )

    if provider == "exotel":
        if not (
            settings.exotel_api_key
            and settings.exotel_api_token
            and settings.exotel_sid
            and settings.exotel_caller_id
            and settings.exotel_app_id
        ):
            raise HTTPException(
                status_code=501,
                detail="Exotel credentials or EXOTEL_APP_ID not configured.",
            )
        flow_url = f"http://my.exotel.com/{settings.exotel_sid}/exoml/start_voice/{settings.exotel_app_id}"
        endpoint = f"https://{settings.exotel_subdomain}/v1/Accounts/{settings.exotel_sid}/Calls/connect.json"
        form_data = {
            "From": payload.phone_number,
            "CallerId": settings.exotel_caller_id.replace("-", ""),
            "Url": flow_url,
            "CustomField": f"sku={payload.product_sku}|qty={payload.requested_qty}|purpose={payload.call_purpose}",
        }
        if settings.public_ai_url:
            form_data["StatusCallback"] = f"{settings.public_ai_url.rstrip('/')}/voice/exotel/status"

        res = httpx.post(
            endpoint,
            auth=(settings.exotel_api_key, settings.exotel_api_token),
            data=form_data,
            timeout=15.0,
        )
        if res.status_code >= 400:
            raise HTTPException(status_code=502, detail=f"Exotel error: {res.text}")
        call_data = res.json().get("Call", {})
        call_sid = call_data.get("Sid")
        now = datetime.now(timezone.utc).isoformat()
        return CallResponse(
            provider="exotel",
            ai_model="groq" if settings.groq_api_key else "gemini",
            is_simulated=False,
            status="IN_PROGRESS",
            external_call_sid=call_sid,
            duration_seconds=0,
            turns=[
                TranscriptTurn(
                    speaker="SYSTEM",
                    text=f"Live Exotel call initiated to {payload.phone_number} (SID: {call_sid})",
                    timestamp=now,
                )
            ],
            raw_text=f"Live Exotel call initiated: {call_sid}",
            quotation=ExtractedQuotation(
                supplier_name=payload.supplier_name,
                product_sku=payload.product_sku,
                available_qty=0,
                unit_price=0.0,
                moq=1,
                delivery_days=0,
                call_outcome="IN_PROGRESS",
            ),
        )

    # Simulator mode: prefer Groq (fast), then Gemini, then deterministic fallback
    for runner in (_try_groq_simulation, _try_gemini_simulation):
        result = runner(payload)
        if result is not None:
            return result
    return _build_deterministic_simulation(payload)


@router.post("/twilio/twiml")
def twilio_opening_twiml(
    product: str = "warehouse inventory",
    sku: str = "SKU",
    qty: int = 50,
    purpose: str = "PURCHASE_QUOTE",
    po: str = "",
) -> Response:
    if purpose == "DELIVERY_FOLLOWUP":
        greeting = escape(
            f"Hello, this is INVENTRIX, an automated procurement assistant, following up on "
            f"Purchase Order {po or 'on file'} for {qty} units of {product}, SKU {sku}. "
            f"Could you please confirm if the shipment has been dispatched and when it will arrive?"
        )
    else:
        greeting = escape(
            f"Hello, this is INVENTRIX, an automated procurement assistant. "
            f"We are looking to order {qty} units of {product}, SKU {sku}. "
            f"Could you please state your available quantity, unit price, minimum order quantity, and delivery timeline?"
        )
    action_url = escape(f"{settings.public_ai_url.rstrip('/')}/voice/twilio/respond?purpose={purpose}")
    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<Response>"
        f'<Gather input="speech" action="{action_url}" method="POST" speechTimeout="auto">'
        f"<Say>{greeting}</Say>"
        "</Gather>"
        "<Say>We did not receive a response. Goodbye.</Say>"
        "</Response>"
    )
    return Response(content=xml, media_type="application/xml")


@router.post("/twilio/respond")
def twilio_speech_respond(SpeechResult: str = Form(default="")) -> Response:
    reply_text = "Thank you for providing those quotation details. Our procurement manager will review and send the purchase order shortly. Goodbye."
    if settings.groq_api_key and SpeechResult:
        try:
            res = httpx.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {settings.groq_api_key}"},
                json={
                    "model": "llama-3.3-70b-versatile",
                    "temperature": 0.2,
                    "messages": [
                        {
                            "role": "system",
                            "content": "You are a polite B2B procurement voice agent. Keep your reply under 25 words. Confirm if price, quantity, MOQ, and delivery time are clear, or ask for the missing one.",
                        },
                        {"role": "user", "content": f"Supplier said: {SpeechResult}"},
                    ],
                },
                timeout=6.0,
            )
            if res.is_success:
                reply_text = res.json()["choices"][0]["message"]["content"].strip()
        except Exception:
            pass

    xml = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        "<Response>"
        f"<Say>{escape(reply_text)}</Say>"
        "</Response>"
    )
    return Response(content=xml, media_type="application/xml")


@router.api_route("/exotel/greeting", methods=["GET", "POST"])
def exotel_dynamic_greeting(
    CustomField: str = "",
) -> Response:
    fields = dict(
        item.split("=", 1) for item in CustomField.split("|") if "=" in item
    )
    sku = fields.get("sku", "inventory item")
    qty = fields.get("qty", "50")
    purpose = fields.get("purpose", "PURCHASE_QUOTE")

    if purpose == "DELIVERY_FOLLOWUP":
        text = (
            f"Hello, this is INVENTRIX calling regarding your active purchase order for "
            f"{qty} units of SKU {sku}. Could you confirm the dispatch status and expected delivery date?"
        )
    else:
        text = (
            f"Hello, this is INVENTRIX, an automated procurement assistant. We are looking to procure "
            f"{qty} units of SKU {sku}. Could you confirm your available quantity, unit price, "
            f"minimum order quantity, and delivery timeline?"
        )
    return Response(content=text, media_type="text/plain")


@router.api_route("/exotel/passthru", methods=["GET", "POST"])
def exotel_passthru(
    CallSid: str = "",
    From: str = "",
    CustomField: str = "",
) -> dict[str, object]:
    return {
        "ok": True,
        "call_sid": CallSid,
        "from": From,
        "custom_field": CustomField,
        "message": "INVENTRIX Exotel passthru connected",
    }


@router.post("/exotel/status")
def exotel_status_callback(
    CallSid: str = Form(default=""),
    Status: str = Form(default=""),
) -> dict[str, object]:
    return {"ok": True, "call_sid": CallSid, "status": Status}
