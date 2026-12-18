import { z } from "zod";
import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createPoSchema = z.object({
  quotationId: z.string().min(1),
  quantity: z.number().int().min(1),
  notes: z.string().trim().max(500).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:read");
    const purchaseOrders = await prisma.purchaseOrder.findMany({
      where: { supplier: { orgId: session.orgId } },
      orderBy: { createdAt: "desc" },
      include: {
        supplier: { select: { id: true, name: true, phone: true } },
        createdBy: { select: { name: true } },
        approvedBy: { select: { name: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true } } },
        },
      },
    });
    return apiSuccess({ purchaseOrders });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:write");
    const body = await request.json();
    const parsed = createPoSchema.parse(body);

    const quotation = await prisma.supplierQuotation.findFirst({
      where: { id: parsed.quotationId, supplier: { orgId: session.orgId } },
      include: { supplier: true, product: true, supplierCall: true },
    });
    if (!quotation) {
      return apiError("Supplier quotation not found", 404);
    }

    if (parsed.quantity < quotation.moq) {
      return apiError(`Order quantity (${parsed.quantity}) is below supplier MOQ (${quotation.moq})`, 400);
    }

    const duplicate = await prisma.purchaseOrder.findFirst({
      where: { quotationId: quotation.id, status: { not: "REJECTED" } },
    });
    if (duplicate) {
      return apiError(`${duplicate.poNumber} already exists for this quotation`, 409);
    }

    const unitPrice = Number(quotation.unitPrice);
    const totalAmount = Number((unitPrice * parsed.quantity + Number(quotation.additionalCharges)).toFixed(2));
    const poNumber = `PO-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const po = await prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId: quotation.supplierId,
        quotationId: quotation.id,
        status: "PENDING_APPROVAL",
        totalAmount,
        currency: quotation.currency,
        notes: parsed.notes || null,
        createdById: session.sub,
        items: {
          create: {
            productId: quotation.productId,
            quantity: parsed.quantity,
            unitPrice,
            totalPrice: Number((unitPrice * parsed.quantity).toFixed(2)),
          },
        },
      },
      include: {
        supplier: { select: { name: true } },
        items: { include: { product: { select: { sku: true, name: true } } } },
      },
    });

    const requestId = quotation.supplierCall?.replenishmentRequestId;
    if (requestId) {
      await prisma.replenishmentRequest.update({
        where: { id: requestId },
        data: { status: "PO_DRAFTED" },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "PURCHASE_ORDER_DRAFTED",
        entityType: "purchase_order",
        entityId: po.id,
        metadata: { poNumber: po.poNumber, totalAmount },
      },
    });

    return apiSuccess({ purchaseOrder: po }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
