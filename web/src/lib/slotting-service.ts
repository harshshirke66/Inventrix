import type { Prisma } from "@prisma/client";
import { boxWeightKg, rankBins } from "./slotting";
import type { WarehouseLayout } from "./warehouse-layout";

/** Reads what the scoring needs and ranks the bins of the warehouse the box is in. */
export async function suggestBins(tx: Prisma.TransactionClient, boxId: string) {
  const box = await tx.stockBox.findUniqueOrThrow({
    where: { id: boxId },
    include: {
      product: true,
      location: { select: { warehouseId: true, warehouse: { select: { layout: true } } } },
    },
  });
  const { product, location } = box;

  const [locations, sameBoxes, recentPicks] = await Promise.all([
    tx.storageLocation.findMany({
      where: { warehouseId: location.warehouseId, isActive: true },
      include: {
        zone: { select: { handlingType: true } },
        inventory: { select: { quantity: true } },
      },
    }),
    tx.stockBox.findMany({
      where: {
        productId: product.id,
        removedAt: null,
        scannedAt: { not: null },
        id: { not: box.id },
      },
      select: { location: { select: { id: true, rack: true, zoneId: true } } },
    }),
    tx.inventoryTransaction.count({
      where: {
        productId: product.id,
        type: "OUTWARD",
        createdAt: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) },
      },
    }),
  ]);

  return rankBins(
    {
      quantity: box.quantity,
      weightKg: boxWeightKg(box.quantity, product.unitOfMeasure, product.weight, product.weightUnit),
      storageType: product.storageType,
      recentPicks,
      sameBins: sameBoxes.map((b) => b.location),
    },
    locations.map((l) => {
      const stored = l.inventory.reduce((sum, i) => sum + i.quantity, 0);
      return {
        id: l.id,
        code: l.code,
        rack: l.rack,
        shelf: l.shelf,
        capacity: l.capacity,
        // The box is already counted in the bin it was booked into.
        occupied: l.id === box.locationId ? stored - box.quantity : stored,
        zoneId: l.zoneId,
        handlingType: l.zone?.handlingType ?? "STANDARD",
      };
    }),
    location.warehouse.layout as unknown as WarehouseLayout | null
  );
}
