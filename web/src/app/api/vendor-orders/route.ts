import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { recordProof } from "@/lib/proofs";
import { documentLinks, publicOrigin } from "@/lib/documents";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { sendOrderMail } from "@/lib/mailer";
import { describeQuantity, PACK_TYPES } from "@/lib/packing";
import { chaseLateOrder, expireStaleCalls } from "@/lib/order-calls";

/** Every order placed with a vendor, with how much of it they say has left. */
export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:read");
    await expireStaleCalls({ supplier: { orgId: session.orgId } });
    // A buyer looking at orders also notices a late one between the scheduled checks, while the
    // vendor's app is closed. A failure here must not hide the list.
    await chaseLateOrder({ orgId: session.orgId }).catch((error) =>
      console.error("Late order follow-up failed:", error)
    );
    const orders = await prisma.purchaseOrder.findMany({
      where: {
        supplier: { orgId: session.orgId },
        status: { in: ["APPROVED", "SENT", "RECEIVED"] },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        followups: {
          orderBy: { createdAt: "desc" },
          take: 5,
          select: { id: true, status: true, automatic: true, summary: true, transcript: true, createdAt: true },
        },
        supplier: { select: { name: true, userId: true } },
        items: {
          include: { product: { select: { sku: true, name: true, unitOfMeasure: true } } },
        },
      },
    });
    return apiSuccess({
      orders: await Promise.all(
        orders.map(async (o) => ({ ...o, documents: await documentLinks(o) }))
      ),
    });
  } catch (error) {
    return handleApiError(error);
  }
}

const orderSchema = z.object({
  supplierId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().min(1).max(1_000_000),
        unitPrice: z.number().min(0).max(10_000_000).default(0),
        /** Units in one pack, when ordering in packs. */
        boxSize: z.number().int().min(1).max(1_000_000).optional(),
        packType: z.enum(PACK_TYPES).optional(),
        packInner: z.number().int().min(1).max(10_000).optional(),
      })
    )
    .min(1)
    .max(50),
  notes: z.string().trim().max(500).optional(),
  /** YYYY-MM-DD the goods are needed by. */
  deadline: z.string().date().optional(),
});

/** Places an order for one or many products with a vendor and tells them by email. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:write");
    const { supplierId, items, notes, deadline } = orderSchema.parse(await request.json());

    const [supplier, products] = await Promise.all([
      prisma.supplier.findFirst({
        where: { id: supplierId, orgId: session.orgId, isActive: true },
      }),
      prisma.product.findMany({
        where: { id: { in: items.map((i) => i.productId) }, orgId: session.orgId },
        select: { id: true, name: true, unitOfMeasure: true },
      }),
    ]);
    if (!supplier) return apiError("Supplier not found", 404);
    const byId = new Map(products.map((p) => [p.id, p]));
    if (items.some((i) => !byId.has(i.productId))) return apiError("Product not found", 404);

    if (items.some((i) => i.boxSize && i.quantity % i.boxSize !== 0)) {
      return apiError("Quantity must be a whole number of packs", 400);
    }

    const poNumber = `PO-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;
    const lines = items.map((i) => ({ ...i, totalPrice: Number((i.quantity * i.unitPrice).toFixed(2)) }));
    const order = await prisma.purchaseOrder.create({
      data: {
        poNumber,
        supplierId,
        status: "SENT",
        currency: "INR",
        totalAmount: Number(lines.reduce((sum, l) => sum + l.totalPrice, 0).toFixed(2)),
        notes: notes || null,
        deadlineAt: deadline ? new Date(deadline) : null,
        createdById: session.sub,
        approvedById: session.sub,
        approvedAt: new Date(),
        items: { create: lines },
      },
      select: { id: true, poNumber: true },
    });
    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "PURCHASE_ORDER_SENT",
        entityType: "purchase_order",
        entityId: order.id,
        metadata: { poNumber },
      },
    });

    await recordProof(order.id, "order");
    const emailed = supplier.email
      ? await sendOrderMail(
          {
            to: supplier.email,
            name: supplier.contactName || supplier.name,
            poNumber,
            deadline,
            notes: notes || undefined,
            documentUrl:
              publicOrigin(request.url) +
              (await documentLinks({ id: order.id, status: "SENT", items: [] }))[0]!.path,
            lines: items.map((i) => {
              const p = byId.get(i.productId)!;
              return {
                product: p.name,
                amount: describeQuantity({
                  quantity: i.quantity,
                  unit: p.unitOfMeasure,
                  boxSize: i.boxSize ?? null,
                  packType: i.packType ?? null,
                  packInner: i.packInner ?? null,
                }),
              };
            }),
          },
          new URL(
            "/logo.png",
            /localhost|127\.0\.0\.1/.test(request.url) ? "https://inventrix-nu.vercel.app" : request.url
          ).toString()
        )
      : false;

    return apiSuccess({ order, emailed, invited: Boolean(supplier.userId) }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
