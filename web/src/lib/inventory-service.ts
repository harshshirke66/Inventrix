import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { createBoxes, MAX_BOXES, moveBoxes, splitIntoBoxes, trimBoxes } from "@/lib/box-service";

export type StockOperationType = "INWARD" | "OUTWARD" | "ADJUSTMENT" | "TRANSFER";

export interface StockOperationInput {
  operationId: string;
  productId: string;
  type: StockOperationType;
  quantity: number;
  locationId?: string;
  fromLocationId?: string;
  toLocationId?: string;
  reason?: string;
  referenceType?: string;
  referenceId?: string;
  performedById: string;
  orgId: string;
  /** Alert thresholds to save on the product along with this movement. */
  minStockLevel?: number;
  reorderQuantity?: number;
  /** A new counting unit, allowed only while the product has no stock. */
  unitOfMeasure?: string;
  /** For arriving stock: how much each packet holds, to give every packet its own code. */
  packSize?: number;
  /** For a transfer of one particular box, which would otherwise take the oldest. */
  boxId?: string;
}

export class InventoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = "InventoryError";
  }
}

async function lockOrCreateInventoryRow(
  tx: Prisma.TransactionClient,
  productId: string,
  locationId: string
): Promise<{ id: string; quantity: number; reservedQuantity: number }> {
  // Ensure row exists before row-level locking
  await tx.inventory.upsert({
    where: { productId_locationId: { productId, locationId } },
    update: {},
    create: { productId, locationId, quantity: 0, reservedQuantity: 0 },
  });

  const rows = await tx.$queryRaw<
    Array<{ id: string; quantity: number; reserved_quantity: number }>
  >`
    SELECT id, quantity, reserved_quantity
    FROM inventory
    WHERE product_id = ${productId} AND location_id = ${locationId}
    FOR UPDATE
  `;

  const row = rows[0];
  if (!row) {
    throw new InventoryError("Failed to lock inventory record", 500);
  }
  return {
    id: row.id,
    quantity: row.quantity,
    reservedQuantity: row.reserved_quantity,
  };
}

export async function executeStockOperation(input: StockOperationInput) {
  if (input.quantity <= 0 && input.type !== "ADJUSTMENT") {
    throw new InventoryError("Quantity must be greater than zero", 400);
  }
  if (input.type === "ADJUSTMENT" && input.quantity < 0) {
    throw new InventoryError("Adjusted quantity cannot be negative", 400);
  }

  return prisma.$transaction((tx) => applyStockOperation(tx, input));
}

/** The stock operation inside a transaction the caller already holds. */
export async function applyStockOperation(
  tx: Prisma.TransactionClient,
  input: StockOperationInput
) {
  // Idempotency check for offline mobile sync & retries
  const existingTx = await tx.inventoryTransaction.findUnique({
    where: { operationId: input.operationId },
    include: { warehouse: { select: { orgId: true } } },
  });
  if (existingTx) {
    if (existingTx.warehouse.orgId !== input.orgId) {
      throw new InventoryError("Operation id is already in use", 409);
    }
    return { transaction: existingTx, idempotentReplay: true };
  }

  const product = await tx.product.findFirst({
    where: { id: input.productId, orgId: input.orgId },
    select: { id: true, sku: true, name: true, minStockLevel: true, isArchived: true },
  });
  if (!product || product.isArchived) {
    throw new InventoryError("Product not found or archived", 404);
  }
  if (input.unitOfMeasure !== undefined) {
    const held = await tx.inventory.aggregate({
      where: { productId: product.id },
      _sum: { quantity: true },
    });
    if (held._sum.quantity) {
      throw new InventoryError("The unit cannot change while this product has stock", 409);
    }
    await tx.product.update({
      where: { id: product.id },
      data: { unitOfMeasure: input.unitOfMeasure },
    });
  }
  if (input.minStockLevel !== undefined || input.reorderQuantity !== undefined) {
    await tx.product.update({
      where: { id: product.id },
      data: { minStockLevel: input.minStockLevel, reorderQuantity: input.reorderQuantity },
    });
    product.minStockLevel = input.minStockLevel ?? product.minStockLevel;
  }

  if (input.type === "TRANSFER") {
    if (!input.fromLocationId || !input.toLocationId) {
      throw new InventoryError("Both source and destination locations are required", 400);
    }
    if (input.fromLocationId === input.toLocationId) {
      throw new InventoryError("Source and destination locations must differ", 400);
    }

    const [fromLoc, toLoc] = await Promise.all([
      tx.storageLocation.findFirst({
        where: { id: input.fromLocationId, warehouse: { orgId: input.orgId } },
      }),
      tx.storageLocation.findFirst({
        where: { id: input.toLocationId, warehouse: { orgId: input.orgId } },
      }),
    ]);
    if (!fromLoc || !toLoc) {
      throw new InventoryError("Storage location not found", 404);
    }

    // Lock in deterministic order to avoid deadlocks
    const [firstId, secondId] =
      input.fromLocationId < input.toLocationId
        ? [input.fromLocationId, input.toLocationId]
        : [input.toLocationId, input.fromLocationId];
    await lockOrCreateInventoryRow(tx, input.productId, firstId);
    await lockOrCreateInventoryRow(tx, input.productId, secondId);

    const sourceInv = await tx.inventory.findUniqueOrThrow({
      where: { productId_locationId: { productId: input.productId, locationId: input.fromLocationId } },
    });
    const available = sourceInv.quantity - sourceInv.reservedQuantity;
    if (available < input.quantity) {
      throw new InventoryError(
        `Insufficient available stock at ${fromLoc.code} (available: ${available})`,
        409
      );
    }

    const newSourceQty = sourceInv.quantity - input.quantity;
    await tx.inventory.update({
      where: { id: sourceInv.id },
      data: { quantity: newSourceQty },
    });

    const destInv = await tx.inventory.findUniqueOrThrow({
      where: { productId_locationId: { productId: input.productId, locationId: input.toLocationId } },
    });
    await tx.inventory.update({
      where: { id: destInv.id },
      data: { quantity: destInv.quantity + input.quantity },
    });

    const ledger = await tx.inventoryTransaction.create({
      data: {
        operationId: input.operationId,
        productId: input.productId,
        warehouseId: fromLoc.warehouseId,
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId,
        type: "TRANSFER",
        quantity: input.quantity,
        previousQty: sourceInv.quantity,
        newQty: newSourceQty,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        reason: input.reason ?? "Stock transfer",
        performedById: input.performedById,
      },
    });

    if (input.boxId) {
      await tx.stockBox.update({
        where: { id: input.boxId },
        data: { locationId: input.toLocationId },
      });
    } else {
      await moveBoxes(tx, product.id, input.fromLocationId, input.toLocationId, input.quantity);
    }
    await trimBoxes(tx, product.id, input.fromLocationId, newSourceQty);

    return { transaction: ledger, idempotentReplay: false };
  }

  // INWARD, OUTWARD, or ADJUSTMENT
  if (!input.locationId) {
    throw new InventoryError("Storage location is required", 400);
  }

  const location = await tx.storageLocation.findFirst({
    where: { id: input.locationId, warehouse: { orgId: input.orgId } },
  });
  if (!location) {
    throw new InventoryError("Storage location not found", 404);
  }

  const current = await lockOrCreateInventoryRow(tx, input.productId, input.locationId);
  let newQty = current.quantity;

  if (input.type === "INWARD") {
    newQty = current.quantity + input.quantity;
  } else if (input.type === "OUTWARD") {
    const available = current.quantity - current.reservedQuantity;
    if (available < input.quantity) {
      throw new InventoryError(
        `Insufficient available stock at ${location.code} (available: ${available})`,
        409
      );
    }
    newQty = current.quantity - input.quantity;
  } else if (input.type === "ADJUSTMENT") {
    if (input.quantity < current.reservedQuantity) {
      throw new InventoryError(
        `Cannot adjust below reserved quantity (${current.reservedQuantity})`,
        409
      );
    }
    newQty = input.quantity;
  }

  await tx.inventory.update({
    where: { id: current.id },
    data: { quantity: newQty },
  });

  let boxes: Array<{ code: string; quantity: number }> = [];
  if (input.type !== "INWARD") {
    await trimBoxes(tx, product.id, location.id, newQty);
  } else if (input.packSize) {
    if (Math.ceil(input.quantity / input.packSize) > MAX_BOXES) {
      throw new InventoryError(`At most ${MAX_BOXES} boxes can be added at once`, 400);
    }
    boxes = await createBoxes(tx, {
      productId: product.id,
      sku: product.sku,
      locationId: location.id,
      contents: splitIntoBoxes(input.quantity, input.packSize),
    });
  }

  const ledger = await tx.inventoryTransaction.create({
    data: {
      operationId: input.operationId,
      productId: input.productId,
      warehouseId: location.warehouseId,
      fromLocationId: input.type === "OUTWARD" ? input.locationId : null,
      toLocationId: input.type === "INWARD" || input.type === "ADJUSTMENT" ? input.locationId : null,
      type: input.type,
      quantity: input.type === "ADJUSTMENT" ? Math.abs(newQty - current.quantity) : input.quantity,
      previousQty: current.quantity,
      newQty,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      reason: input.reason ?? null,
      performedById: input.performedById,
    },
  });

  // Check total stock across all locations for low-stock detection
  const totalAgg = await tx.inventory.aggregate({
    where: { productId: input.productId },
    _sum: { quantity: true, reservedQuantity: true },
  });
  const totalAvailable =
    (totalAgg._sum.quantity ?? 0) - (totalAgg._sum.reservedQuantity ?? 0);

  const unread = {
    orgId: input.orgId,
    type: "LOW_STOCK",
    isRead: false,
    metadata: { path: ["productId"], equals: product.id },
  };
  if (totalAvailable > product.minStockLevel) {
    await tx.notification.updateMany({ where: unread, data: { isRead: true } });
  } else if (!(await tx.notification.findFirst({ where: unread }))) {
    await tx.notification.create({
      data: {
        orgId: input.orgId,
        roleTarget: "PROCUREMENT_MANAGER",
        type: "LOW_STOCK",
        title: `Low stock alert: ${product.name}`,
        message: `${product.sku} available stock (${totalAvailable}) is at or below minimum threshold (${product.minStockLevel}).`,
        metadata: {
          productId: product.id,
          sku: product.sku,
          availableStock: totalAvailable,
          minStockLevel: product.minStockLevel,
        },
      },
    });
  }

  return { transaction: ledger, idempotentReplay: false, boxes };
}
