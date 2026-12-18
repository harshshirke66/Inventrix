import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { computeReplenishmentQty } from "@/lib/procurement-service";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:read");
    const requests = await prisma.replenishmentRequest.findMany({
      where: { product: { orgId: session.orgId }, status: { not: "CLOSED" } },
      orderBy: [{ status: "asc" }, { createdAt: "desc" }],
      include: {
        product: {
          include: {
            supplierProducts: {
              include: {
                supplier: {
                  select: {
                    id: true,
                    name: true,
                    phone: true,
                    email: true,
                    reliabilityScore: true,
                    leadTimeDays: true,
                  },
                },
              },
            },
          },
        },
        supplierCalls: {
          orderBy: { startedAt: "desc" },
          include: {
            supplier: { select: { id: true, name: true } },
            transcript: true,
            quotation: true,
          },
        },
      },
    });
    return apiSuccess({ requests });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "procurement:write");

    const [products, openPOItems] = await Promise.all([
      prisma.product.findMany({
        where: { orgId: session.orgId, isArchived: false },
        include: {
          inventory: { select: { quantity: true, reservedQuantity: true } },
        },
      }),
      prisma.purchaseOrderItem.findMany({
        where: {
          purchaseOrder: {
            supplier: { orgId: session.orgId },
            status: { in: ["DRAFT", "PENDING_APPROVAL", "APPROVED", "SENT"] },
          },
        },
        select: { productId: true, quantity: true },
      }),
    ]);

    const pendingByProduct = new Map<string, number>();
    for (const item of openPOItems) {
      pendingByProduct.set(
        item.productId,
        (pendingByProduct.get(item.productId) ?? 0) + item.quantity
      );
    }

    const createdOrUpdated = [];
    for (const p of products) {
      if (!p.inventory.length) continue;
      const total = p.inventory.reduce((s, i) => s + i.quantity, 0);
      const reserved = p.inventory.reduce((s, i) => s + i.reservedQuantity, 0);
      const available = total - reserved;
      const pendingPoQty = pendingByProduct.get(p.id) ?? 0;

      const recommendedQty = computeReplenishmentQty(
        available,
        p.minStockLevel,
        p.reorderQuantity,
        pendingPoQty
      );

      if (recommendedQty > 0) {
        const existingOpen = await prisma.replenishmentRequest.findFirst({
          where: { productId: p.id, status: { in: ["OPEN", "CALLING", "QUOTED"] } },
        });

        if (existingOpen) {
          const updated = await prisma.replenishmentRequest.update({
            where: { id: existingOpen.id },
            data: {
              currentStock: total,
              reservedStock: reserved,
              minStockLevel: p.minStockLevel,
              recommendedQty,
            },
          });
          createdOrUpdated.push(updated);
        } else {
          const created = await prisma.replenishmentRequest.create({
            data: {
              productId: p.id,
              currentStock: total,
              reservedStock: reserved,
              minStockLevel: p.minStockLevel,
              recommendedQty,
              status: "OPEN",
            },
          });
          createdOrUpdated.push(created);
        }
      } else {
        // Stock recovered, so an untouched request is no longer needed.
        await prisma.replenishmentRequest.updateMany({
          where: { productId: p.id, status: "OPEN" },
          data: { status: "CLOSED" },
        });
      }
    }

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "REPLENISHMENT_SCAN_RUN",
        entityType: "replenishment_request",
        metadata: { detectedCount: createdOrUpdated.length },
      },
    });

    return apiSuccess({ detectedCount: createdOrUpdated.length, requests: createdOrUpdated });
  } catch (error) {
    return handleApiError(error);
  }
}
