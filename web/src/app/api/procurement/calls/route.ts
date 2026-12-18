import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { rankSupplierQuotations } from "@/lib/procurement-service";

const quoteCallSchema = z.object({
  callPurpose: z.literal("PURCHASE_QUOTE").default("PURCHASE_QUOTE"),
  replenishmentRequestId: z.string().min(1),
  supplierIds: z.array(z.string().min(1)).min(1),
});

const followUpCallSchema = z.object({
  callPurpose: z.literal("DELIVERY_FOLLOWUP"),
  purchaseOrderId: z.string().min(1),
});

const initiateCallsSchema = z.union([followUpCallSchema, quoteCallSchema]);

interface AiVoiceResponse {
  provider: string;
  ai_model?: string;
  is_simulated: boolean;
  status: string;
  external_call_sid?: string | null;
  duration_seconds: number;
  turns: Array<{ speaker: string; text: string; timestamp: string }>;
  raw_text: string;
  quotation: {
    available_qty: number;
    unit_price: number;
    currency: string;
    moq: number;
    delivery_days: number;
    additional_charges: number;
    validity_days: number;
    call_outcome: string;
  };
}

function buildLocalFallbackSimulation(params: {
  callPurpose: "PURCHASE_QUOTE" | "DELIVERY_FOLLOWUP";
  poNumber?: string;
  supplierName: string;
  productName: string;
  productSku: string;
  requestedQty: number;
  unitPrice: number;
  moq: number;
  leadTimeDays: number;
}): AiVoiceResponse {
  const now = new Date().toISOString();
  if (params.callPurpose === "DELIVERY_FOLLOWUP") {
    const poRef = params.poNumber ?? "active PO";
    const turns = [
      {
        speaker: "AI_AGENT",
        text: `Hello, this is INVENTRIX calling on behalf of Warehouse Operations to follow up on Purchase Order ${poRef} for ${params.requestedQty} units of ${params.productName} (${params.productSku}). Could you confirm dispatch status and expected arrival time?`,
        timestamp: now,
      },
      {
        speaker: "SUPPLIER",
        text: `Hi, ${params.supplierName} here. Order ${poRef} has been dispatched and is in transit. Expected delivery in ${params.leadTimeDays} business days.`,
        timestamp: now,
      },
    ];
    return {
      provider: "simulator",
      is_simulated: true,
      status: "SIMULATED",
      duration_seconds: 32,
      turns,
      raw_text: turns.map((t) => `[${t.speaker}] ${t.text}`).join("\n"),
      quotation: {
        available_qty: params.requestedQty,
        unit_price: params.unitPrice,
        currency: "USD",
        moq: 1,
        delivery_days: params.leadTimeDays,
        additional_charges: 0,
        validity_days: 7,
        call_outcome: "IN_TRANSIT",
      },
    };
  }

  const availQty = Math.max(params.requestedQty, params.moq);
  const turns = [
    {
      speaker: "AI_AGENT",
      text: `Hello, this is INVENTRIX calling on behalf of Warehouse Operations. We need ${params.requestedQty} units of ${params.productName} (${params.productSku}). Can you confirm available quantity, unit price, MOQ, and delivery time?`,
      timestamp: now,
    },
    {
      speaker: "SUPPLIER",
      text: `Hi, ${params.supplierName} here. We have ${availQty} units ready at $${params.unitPrice.toFixed(2)} USD per unit, MOQ ${params.moq}, delivery in ${params.leadTimeDays} days with $0.00 extra charges.`,
      timestamp: now,
    },
  ];
  return {
    provider: "simulator",
    is_simulated: true,
    status: "SIMULATED",
    duration_seconds: 38,
    turns,
    raw_text: turns.map((t) => `[${t.speaker}] ${t.text}`).join("\n"),
    quotation: {
      available_qty: availQty,
      unit_price: params.unitPrice,
      currency: "USD",
      moq: params.moq,
      delivery_days: params.leadTimeDays,
      additional_charges: 0,
      validity_days: 7,
      call_outcome: "QUOTED",
    },
  };
}

async function invokeAiVoice(payload: Record<string, unknown>): Promise<AiVoiceResponse | null> {
  const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
  const aiKey = process.env.AI_SERVICE_API_KEY || "";
  try {
    const res = await fetch(`${aiUrl}/voice/initiate-call`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-ai-key": aiKey },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      return (await res.json()) as AiVoiceResponse;
    }
  } catch {
    // Fallback handled by caller
  }
  return null;
}

export async function GET(request: Request) {
  try {
    await requireAuth(request, "procurement:read");
    const calls = await prisma.supplierCall.findMany({
      orderBy: { startedAt: "desc" },
      take: 30,
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        product: { select: { id: true, sku: true, name: true } },
        purchaseOrder: { select: { id: true, poNumber: true } },
        transcript: true,
        quotation: true,
      },
    });
    return apiSuccess({ calls });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:write");
    const body = await request.json();
    const parsed = initiateCallsSchema.parse(body);

    const voiceProvider = (process.env.VOICE_PROVIDER || "simulator").toLowerCase();
    if (voiceProvider === "exotel") {
      return apiError(
        "Exotel credentials are not configured. Set VOICE_PROVIDER=simulator for demo calling.",
        501
      );
    }

    if (parsed.callPurpose === "DELIVERY_FOLLOWUP") {
      const po = await prisma.purchaseOrder.findUnique({
        where: { id: parsed.purchaseOrderId },
        include: {
          supplier: true,
          items: { include: { product: true } },
        },
      });
      if (!po) {
        return apiError("Purchase order not found", 404);
      }
      const phone = po.supplier.phone?.trim();
      if (!phone) {
        return apiError(`Supplier "${po.supplier.name}" has no contact phone number configured`, 400);
      }
      const primaryItem = po.items[0];
      if (!primaryItem) {
        return apiError("Purchase order has no items", 400);
      }

      const voiceRes =
        (await invokeAiVoice({
          supplier_name: po.supplier.name,
          phone_number: phone,
          product_name: primaryItem.product.name,
          product_sku: primaryItem.product.sku,
          requested_qty: primaryItem.quantity,
          call_purpose: "DELIVERY_FOLLOWUP",
          po_number: po.poNumber,
          reference_unit_price: Number(primaryItem.unitPrice),
          reference_lead_days: po.supplier.leadTimeDays,
        })) ??
        buildLocalFallbackSimulation({
          callPurpose: "DELIVERY_FOLLOWUP",
          poNumber: po.poNumber,
          supplierName: po.supplier.name,
          productName: primaryItem.product.name,
          productSku: primaryItem.product.sku,
          requestedQty: primaryItem.quantity,
          unitPrice: Number(primaryItem.unitPrice),
          moq: 1,
          leadTimeDays: po.supplier.leadTimeDays,
        });

      const call = await prisma.supplierCall.create({
        data: {
          purchaseOrderId: po.id,
          supplierId: po.supplierId,
          productId: primaryItem.productId,
          phoneNumber: phone,
          callPurpose: "DELIVERY_FOLLOWUP",
          provider: voiceRes.provider,
          isSimulated: voiceRes.is_simulated,
          status: voiceRes.is_simulated ? "SIMULATED" : "IN_PROGRESS",
          externalCallSid: voiceRes.external_call_sid ?? null,
          durationSeconds: voiceRes.duration_seconds,
          endedAt: voiceRes.is_simulated ? new Date() : null,
          transcript: {
            create: {
              turns: voiceRes.turns,
              rawText: voiceRes.raw_text,
            },
          },
        },
        include: {
          supplier: { select: { id: true, name: true } },
          purchaseOrder: { select: { id: true, poNumber: true } },
          transcript: true,
        },
      });

      await prisma.purchaseOrder.update({
        where: { id: po.id },
        data: {
          notes: `Follow-up (${voiceRes.quotation.call_outcome}): ETA ~${voiceRes.quotation.delivery_days} days`,
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: session.sub,
          action: "PO_DELIVERY_FOLLOWUP_CALL",
          entityType: "purchase_order",
          entityId: po.id,
          metadata: { poNumber: po.poNumber, isSimulated: voiceRes.is_simulated },
        },
      });

      return apiSuccess({ call }, 201);
    }

    // PURCHASE_QUOTE workflow
    const reqRecord = await prisma.replenishmentRequest.findUnique({
      where: { id: parsed.replenishmentRequestId },
      include: { product: true },
    });
    if (!reqRecord) {
      return apiError("Replenishment request not found", 404);
    }

    const suppliers = await prisma.supplier.findMany({
      where: { id: { in: parsed.supplierIds }, isActive: true },
      include: {
        supplierProducts: { where: { productId: reqRecord.productId } },
      },
    });
    if (!suppliers.length) {
      return apiError("No eligible active suppliers found", 404);
    }

    await prisma.replenishmentRequest.update({
      where: { id: reqRecord.id },
      data: { status: "CALLING" },
    });

    const createdCalls = [];

    for (const sup of suppliers) {
      const phone = sup.phone?.trim();
      if (!phone) {
        return apiError(`Supplier "${sup.name}" has no contact phone number configured`, 400);
      }

      const sp = sup.supplierProducts[0];
      const refPrice = sp ? Number(sp.unitPrice) : 25.0;
      const refMoq = sp?.moq ?? 1;
      const refLead = sp?.leadTimeDays ?? sup.leadTimeDays;

      const voiceRes =
        (await invokeAiVoice({
          supplier_name: sup.name,
          phone_number: phone,
          product_name: reqRecord.product.name,
          product_sku: reqRecord.product.sku,
          requested_qty: reqRecord.recommendedQty,
          call_purpose: "PURCHASE_QUOTE",
          reference_unit_price: refPrice,
          reference_moq: refMoq,
          reference_lead_days: refLead,
        })) ??
        buildLocalFallbackSimulation({
          callPurpose: "PURCHASE_QUOTE",
          supplierName: sup.name,
          productName: reqRecord.product.name,
          productSku: reqRecord.product.sku,
          requestedQty: reqRecord.recommendedQty,
          unitPrice: refPrice,
          moq: refMoq,
          leadTimeDays: refLead,
        });

      const call = await prisma.supplierCall.create({
        data: {
          replenishmentRequestId: reqRecord.id,
          supplierId: sup.id,
          productId: reqRecord.productId,
          phoneNumber: phone,
          callPurpose: "PURCHASE_QUOTE",
          provider: voiceRes.provider,
          isSimulated: voiceRes.is_simulated,
          status: voiceRes.is_simulated ? "SIMULATED" : "IN_PROGRESS",
          externalCallSid: voiceRes.external_call_sid ?? null,
          durationSeconds: voiceRes.duration_seconds,
          endedAt: voiceRes.is_simulated ? new Date() : null,
          transcript: {
            create: {
              turns: voiceRes.turns,
              rawText: voiceRes.raw_text,
            },
          },
          quotation: {
            create: {
              supplierId: sup.id,
              productId: reqRecord.productId,
              availableQty: voiceRes.quotation.available_qty,
              unitPrice: voiceRes.quotation.unit_price,
              currency: voiceRes.quotation.currency,
              moq: voiceRes.quotation.moq,
              deliveryDays: voiceRes.quotation.delivery_days,
              additionalCharges: voiceRes.quotation.additional_charges,
              validityDays: voiceRes.quotation.validity_days,
              callOutcome: voiceRes.quotation.call_outcome,
            },
          },
        },
        include: {
          supplier: { select: { id: true, name: true } },
          transcript: true,
          quotation: true,
        },
      });
      createdCalls.push(call);
    }

    const allQuotes = await prisma.supplierQuotation.findMany({
      where: { productId: reqRecord.productId },
      include: { supplier: { select: { id: true, name: true, reliabilityScore: true } } },
    });

    const ranked = rankSupplierQuotations(
      allQuotes.map((q) => ({
        id: q.id,
        supplierId: q.supplierId,
        supplierName: q.supplier.name,
        reliabilityScore: q.supplier.reliabilityScore,
        availableQty: q.availableQty,
        unitPrice: Number(q.unitPrice),
        currency: q.currency,
        moq: q.moq,
        deliveryDays: q.deliveryDays,
        additionalCharges: Number(q.additionalCharges),
      })),
      reqRecord.recommendedQty
    );

    await prisma.$transaction([
      ...ranked.map((r) =>
        prisma.supplierQuotation.update({
          where: { id: r.id },
          data: {
            isRecommended: r.isRecommended,
            recommendationReason: r.recommendationReason,
          },
        })
      ),
      prisma.replenishmentRequest.update({
        where: { id: reqRecord.id },
        data: { status: "QUOTED" },
      }),
      prisma.auditLog.create({
        data: {
          userId: session.sub,
          action: "SUPPLIER_CALLS_INITIATED",
          entityType: "replenishment_request",
          entityId: reqRecord.id,
          metadata: { supplierCount: createdCalls.length },
        },
      }),
    ]);

    return apiSuccess({ calls: createdCalls, rankedQuotations: ranked }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
