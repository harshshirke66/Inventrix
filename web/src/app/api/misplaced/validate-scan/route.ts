import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { validateLockerBarcode } from "@/lib/locker-codes";

const validateSchema = z.object({
  warehouseId: z.string().min(1),
  lockerCode: z.string().min(2),
  productCode: z.string().min(2),
  quantity: z.number().int().min(1).max(500).default(1),
});

/**
 * Layer 1 Prevention: Two-scan rule at storage time.
 * 1. Validates check digit on the locker barcode (e.g., L-014-7).
 * 2. Matches product barcode/SKU against the locker's assigned SKU & capacity.
 * 3. Logs either a confirmed PUTAWAY transaction or a blocked MisplacementAttempt.
 */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const body = validateSchema.parse(await request.json());

    const check = validateLockerBarcode(body.lockerCode, true);
    if (!check.valid) {
      return apiError(check.reason ?? "Invalid locker barcode", 422, {
        stage: "CHECK_DIGIT",
      });
    }

    const locker = await prisma.storageLocation.findFirst({
      where: {
        warehouseId: body.warehouseId,
        OR: [{ barcode: check.normalized }, { code: check.normalized }],
      },
      include: {
        assignedProduct: { select: { id: true, sku: true, name: true, barcode: true } },
        inventory: { select: { quantity: true } },
      },
    });
    if (!locker) {
      return apiError(`Locker ${check.normalized} not found in warehouse`, 404);
    }

    const product = await prisma.product.findFirst({
      where: {
        orgId: session.orgId,
        OR: [
          { barcode: body.productCode.trim() },
          { sku: body.productCode.trim().toUpperCase() },
        ],
      },
    });
    if (!product) {
      return apiError(`Product barcode/SKU "${body.productCode}" not found`, 404);
    }

    const currentUsed = locker.inventory.reduce((sum, inv) => sum + inv.quantity, 0);
    if (currentUsed + body.quantity > locker.capacity) {
      await prisma.misplacementAttempt.create({
        data: {
          orgId: session.orgId,
          warehouseId: body.warehouseId,
          productId: product.id,
          scannedLocationId: locker.id,
          workerId: session.sub,
          reason: `Capacity exceeded (${currentUsed + body.quantity}/${locker.capacity})`,
        },
      });
      return apiSuccess({
        allowed: false,
        reason: `Blocked: ${locker.code} capacity exceeded (${currentUsed}/${locker.capacity}).`,
        scannedLocker: locker.code,
        product: { id: product.id, sku: product.sku, name: product.name },
        correctLocker: null,
      });
    }

    // Check SKU assignment mismatch
    if (locker.assignedProductId && locker.assignedProductId !== product.id) {
      const correctLocker = await prisma.storageLocation.findFirst({
        where: { warehouseId: body.warehouseId, assignedProductId: product.id },
        select: { id: true, code: true, barcode: true },
      });

      const reason = `SKU mismatch: ${product.name} (${product.sku}) does not belong in ${locker.code}${
        locker.assignedProduct ? ` (assigned to ${locker.assignedProduct.name})` : ""
      }.`;

      await prisma.misplacementAttempt.create({
        data: {
          orgId: session.orgId,
          warehouseId: body.warehouseId,
          productId: product.id,
          scannedLocationId: locker.id,
          expectedLocationId: correctLocker?.id ?? null,
          workerId: session.sub,
          reason,
        },
      });

      return apiSuccess({
        allowed: false,
        reason,
        scannedLocker: locker.code,
        product: { id: product.id, sku: product.sku, name: product.name },
        correctLocker: correctLocker
          ? { code: correctLocker.code, barcode: correctLocker.barcode }
          : null,
      });
    }

    // Match: store inventory & log INWARD transaction
    await prisma.$transaction(async (tx) => {
      const existingInv = await tx.inventory.findUnique({
        where: { productId_locationId: { productId: product.id, locationId: locker.id } },
        select: { quantity: true },
      });
      const prevQty = existingInv?.quantity ?? 0;
      const newQty = prevQty + body.quantity;

      await tx.inventory.upsert({
        where: { productId_locationId: { productId: product.id, locationId: locker.id } },
        update: { quantity: newQty, lastVerifiedAt: new Date() },
        create: {
          productId: product.id,
          locationId: locker.id,
          quantity: newQty,
          lastVerifiedAt: new Date(),
        },
      });
      await tx.inventoryTransaction.create({
        data: {
          operationId: `scan-${randomUUID()}`,
          productId: product.id,
          warehouseId: body.warehouseId,
          toLocationId: locker.id,
          type: "INWARD",
          quantity: body.quantity,
          previousQty: prevQty,
          newQty,
          performedById: session.sub,
          reason: "Layer 1 two-scan verified putaway",
        },
      });
    });

    return apiSuccess({
      allowed: true,
      reason: `Verified: ${body.quantity}x ${product.name} stored in ${locker.code}.`,
      scannedLocker: locker.code,
      product: { id: product.id, sku: product.sku, name: product.name },
      correctLocker: { code: locker.code, barcode: locker.barcode },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
