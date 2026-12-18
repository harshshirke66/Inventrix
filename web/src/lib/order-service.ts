import { trimBoxes } from "@/lib/box-service";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

export interface OrderLineInput {
  productId: string;
  quantity: number;
}

export interface CreateOrderInput {
  customerName: string;
  customerEmail?: string;
  warehouseId: string;
  notes?: string;
  items: OrderLineInput[];
  createdById: string;
  orgId: string;
}

export class OrderError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 400
  ) {
    super(message);
    this.name = "OrderError";
  }
}

async function lockOrder(tx: Prisma.TransactionClient, orderId: string, orgId: string) {
  await tx.$queryRaw`SELECT id FROM orders WHERE id = ${orderId} FOR UPDATE`;
  const order = await tx.order.findFirst({ where: { id: orderId, warehouse: { orgId } } });
  if (!order) {
    throw new OrderError("Order not found", 404);
  }
  return order;
}

export async function createOrderAndReserve(input: CreateOrderInput) {
  // One line per product: an order holds a single item row for each.
  const quantities = new Map<string, number>();
  for (const item of input.items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  if (!input.items.length) {
    throw new OrderError("Order must contain at least one item", 400);
  }

  for (const item of input.items) {
    if (item.quantity <= 0) {
      throw new OrderError("Item quantity must be greater than zero", 400);
    }
  }

  return prisma.$transaction(async (tx) => {
    const warehouse = await tx.warehouse.findFirst({
      where: { id: input.warehouseId, orgId: input.orgId },
    });
    if (!warehouse) {
      throw new OrderError("Warehouse not found", 404);
    }

    const orderNumber = `ORD-${Date.now().toString(36).toUpperCase()}-${randomUUID().slice(0, 4).toUpperCase()}`;

    const order = await tx.order.create({
      data: {
        orderNumber,
        customerName: input.customerName,
        customerEmail: input.customerEmail || null,
        warehouseId: input.warehouseId,
        status: "RESERVED",
        notes: input.notes || null,
        createdById: input.createdById,
      },
    });

    let taskSeq = 1;

    for (const [productId, quantity] of quantities) {
      const line = { productId, quantity };
      const product = await tx.product.findFirst({
        where: { id: line.productId, orgId: input.orgId },
        select: { id: true, sku: true, name: true, isArchived: true },
      });
      if (!product || product.isArchived) {
        throw new OrderError(`Product ${line.productId} not found or archived`, 404);
      }

      // Lock inventory rows for this product in the target warehouse
      const invRows = await tx.$queryRaw<
        Array<{
          id: string;
          location_id: string;
          quantity: number;
          reserved_quantity: number;
        }>
      >`
        SELECT i.id, i.location_id, i.quantity, i.reserved_quantity
        FROM inventory i
        INNER JOIN storage_locations sl ON sl.id = i.location_id
        WHERE i.product_id = ${line.productId}
          AND sl.warehouse_id = ${input.warehouseId}
        ORDER BY (i.quantity - i.reserved_quantity) DESC
        FOR UPDATE OF i
      `;

      const totalAvailable = invRows.reduce(
        (sum, r) => sum + Math.max(0, r.quantity - r.reserved_quantity),
        0
      );

      if (totalAvailable < line.quantity) {
        throw new OrderError(
          `Insufficient available stock for ${product.sku} (requested: ${line.quantity}, available: ${totalAvailable})`,
          409
        );
      }

      await tx.orderItem.create({
        data: {
          orderId: order.id,
          productId: line.productId,
          requestedQty: line.quantity,
          reservedQty: line.quantity,
        },
      });

      let remaining = line.quantity;
      for (const row of invRows) {
        if (remaining <= 0) break;
        const rowAvail = Math.max(0, row.quantity - row.reserved_quantity);
        if (rowAvail <= 0) continue;

        const allocate = Math.min(remaining, rowAvail);
        await tx.inventory.update({
          where: { id: row.id },
          data: { reservedQuantity: row.reserved_quantity + allocate },
        });

        await tx.stockReservation.create({
          data: {
            orderId: order.id,
            productId: line.productId,
            locationId: row.location_id,
            quantity: allocate,
            status: "ACTIVE",
          },
        });

        await tx.pickingTask.create({
          data: {
            orderId: order.id,
            productId: line.productId,
            locationId: row.location_id,
            quantity: allocate,
            sequenceOrder: taskSeq++,
            status: "PENDING",
          },
        });

        await tx.inventoryTransaction.create({
          data: {
            operationId: `res-${order.id}-${row.location_id}-${line.productId}-${randomUUID().slice(0, 6)}`,
            productId: line.productId,
            warehouseId: input.warehouseId,
            fromLocationId: row.location_id,
            type: "RESERVATION",
            quantity: allocate,
            previousQty: row.quantity,
            newQty: row.quantity,
            referenceType: "order",
            referenceId: order.id,
            reason: `Reserved for order ${orderNumber}`,
            performedById: input.createdById,
          },
        });

        remaining -= allocate;
      }
    }

    return tx.order.findUniqueOrThrow({
      where: { id: order.id },
      include: {
        items: { include: { product: { select: { id: true, sku: true, name: true } } } },
        pickingTasks: {
          orderBy: { sequenceOrder: "asc" },
          include: {
            product: { select: { sku: true, name: true } },
            location: { select: { id: true, code: true, rack: true, shelf: true, bin: true } },
          },
        },
      },
    });
  });
}

export async function confirmPickingTask(
  taskId: string,
  pickedQty: number,
  operatorId: string,
  orgId: string
) {
  if (pickedQty <= 0) {
    throw new OrderError("Picked quantity must be greater than zero", 400);
  }

  return prisma.$transaction(async (tx) => {
    const task = await tx.pickingTask.findUnique({
      where: { id: taskId },
      include: { order: true },
    });
    if (!task) {
      throw new OrderError("Picking task not found", 404);
    }
    // Picking and cancelling take this lock, so they cannot run over each other.
    const order = await lockOrder(tx, task.orderId, orgId);
    if (order.status === "CANCELLED" || order.status === "COMPLETED") {
      throw new OrderError(`Cannot pick for a ${order.status.toLowerCase()} order`, 409);
    }
    const fresh = await tx.pickingTask.findUniqueOrThrow({ where: { id: taskId } });
    task.status = fresh.status;
    if (task.status === "COMPLETED") {
      throw new OrderError("Picking task is already completed", 409);
    }
    if (pickedQty > task.quantity) {
      throw new OrderError(`Picked quantity cannot exceed assigned quantity (${task.quantity})`, 400);
    }

    const invRows = await tx.$queryRaw<
      Array<{ id: string; quantity: number; reserved_quantity: number }>
    >`
      SELECT id, quantity, reserved_quantity
      FROM inventory
      WHERE product_id = ${task.productId} AND location_id = ${task.locationId}
      FOR UPDATE
    `;
    const inv = invRows[0];
    if (!inv || inv.quantity < pickedQty || inv.reserved_quantity < task.quantity) {
      throw new OrderError("Inventory reservation state mismatch", 409);
    }

    const newQty = inv.quantity - pickedQty;
    await tx.inventory.update({
      where: { id: inv.id },
      data: {
        quantity: newQty,
        // A short pick closes the task, so the whole reservation is given up.
        reservedQuantity: inv.reserved_quantity - task.quantity,
      },
    });

    await trimBoxes(tx, task.productId, task.locationId, newQty);

    await tx.storageLocation.update({
      where: { id: task.locationId },
      data: { pickingFrequency: { increment: 1 } },
    });

    await tx.pickingTask.update({
      where: { id: task.id },
      data: {
        pickedQty,
        status: "COMPLETED",
        assignedToId: operatorId,
        completedAt: new Date(),
      },
    });

    await tx.orderItem.update({
      where: { orderId_productId: { orderId: task.orderId, productId: task.productId } },
      data: { pickedQty: { increment: pickedQty } },
    });

    await tx.stockReservation.updateMany({
      where: {
        orderId: task.orderId,
        productId: task.productId,
        locationId: task.locationId,
        status: "ACTIVE",
      },
      data: { status: "FULFILLED" },
    });

    await tx.inventoryTransaction.create({
      data: {
        operationId: `pick-${task.id}`,
        productId: task.productId,
        warehouseId: task.order.warehouseId,
        fromLocationId: task.locationId,
        type: "OUTWARD",
        quantity: pickedQty,
        previousQty: inv.quantity,
        newQty,
        referenceType: "picking_task",
        referenceId: task.id,
        reason: `Picked for order ${task.order.orderNumber}`,
        performedById: operatorId,
      },
    });

    const pendingCount = await tx.pickingTask.count({
      where: { orderId: task.orderId, status: { not: "COMPLETED" } },
    });

    await tx.order.update({
      where: { id: task.orderId },
      data: { status: pendingCount === 0 ? "PICKED" : "PICKING" },
    });

    return { taskId: task.id, pickedQty, orderStatus: pendingCount === 0 ? "PICKED" : "PICKING" };
  });
}

export async function cancelOrderAndRelease(orderId: string, userId: string, orgId: string) {
  return prisma.$transaction(async (tx) => {
    const order = await lockOrder(tx, orderId, orgId);
    if (order.status === "COMPLETED" || order.status === "PICKED" || order.status === "CANCELLED") {
      throw new OrderError(`Cannot cancel order in ${order.status} state`, 409);
    }

    const reservations = await tx.stockReservation.findMany({
      where: { orderId, status: "ACTIVE" },
    });

    for (const res of reservations) {
      const rows = await tx.$queryRaw<
        Array<{ id: string; quantity: number; reserved_quantity: number }>
      >`
        SELECT id, quantity, reserved_quantity
        FROM inventory
        WHERE product_id = ${res.productId} AND location_id = ${res.locationId}
        FOR UPDATE
      `;
      const inv = rows[0];
      if (inv) {
        await tx.inventory.update({
          where: { id: inv.id },
          data: { reservedQuantity: Math.max(0, inv.reserved_quantity - res.quantity) },
        });
        await tx.inventoryTransaction.create({
          data: {
            operationId: `rel-${res.id}`,
            productId: res.productId,
            warehouseId: order.warehouseId,
            toLocationId: res.locationId,
            type: "RELEASE",
            quantity: res.quantity,
            previousQty: inv.quantity,
            newQty: inv.quantity,
            referenceType: "order",
            referenceId: order.id,
            reason: `Released from cancelled order ${order.orderNumber}`,
            performedById: userId,
          },
        });
      }
    }

    await tx.stockReservation.updateMany({
      where: { orderId, status: "ACTIVE" },
      data: { status: "RELEASED" },
    });

    return tx.order.update({
      where: { id: orderId },
      data: { status: "CANCELLED" },
    });
  });
}

export interface StorageRecommendationInput {
  warehouseId: string;
  productId: string;
  quantity: number;
}

export interface LocationCandidate {
  locationId: string;
  code: string;
  availableCapacity: number;
  sameProductPresent: boolean;
  pickingFrequency: number;
  score: number;
  reasons: string[];
}

export function scoreStorageLocations(
  locations: Array<{
    id: string;
    code: string;
    capacity: number;
    occupied: number;
    pickingFrequency: number;
    hasSameProduct: boolean;
  }>,
  requiredQty: number
): LocationCandidate[] {
  return locations
    .map((loc) => {
      const availableCapacity = Math.max(0, loc.capacity - loc.occupied);
      if (availableCapacity < requiredQty) {
        return null;
      }
      const reasons: string[] = [];
      let score = 0;

      // Prefer co-locating with existing inventory of the same SKU
      if (loc.hasSameProduct) {
        score += 40;
        reasons.push("Co-located with existing SKU stock");
      }

      // Prefer balanced capacity fit (avoid wasting huge bins on tiny quantities)
      const utilizationAfter = (loc.occupied + requiredQty) / Math.max(1, loc.capacity);
      score += Math.round(utilizationAfter * 30);
      reasons.push(`${availableCapacity} units capacity available`);

      // Prefer higher-frequency bins for active items
      const freqBoost = Math.min(20, loc.pickingFrequency * 2);
      score += freqBoost;
      if (freqBoost > 0) {
        reasons.push(`Active pick zone (frequency: ${loc.pickingFrequency})`);
      }

      return {
        locationId: loc.id,
        code: loc.code,
        availableCapacity,
        sameProductPresent: loc.hasSameProduct,
        pickingFrequency: loc.pickingFrequency,
        score,
        reasons,
      };
    })
    .filter((c): c is LocationCandidate => c !== null)
    .sort((a, b) => b.score - a.score);
}
