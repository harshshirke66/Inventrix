import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "dashboard:read");

    const [
      products,
      locations,
      recentTransactions,
      unreadAlerts,
      supplierCount,
      archivedStock,
    ] = await Promise.all([
      prisma.product.findMany({
        where: { orgId: session.orgId, isArchived: false },
        select: {
          id: true,
          sku: true,
          name: true,
          minStockLevel: true,
          category: { select: { name: true } },
          inventory: { select: { quantity: true, reservedQuantity: true } },
        },
      }),
      prisma.storageLocation.findMany({
        where: { isActive: true, warehouse: { orgId: session.orgId } },
        select: {
          capacity: true,
          inventory: { select: { quantity: true } },
        },
      }),
      prisma.inventoryTransaction.findMany({
        where: { warehouse: { orgId: session.orgId } },
        orderBy: { createdAt: "desc" },
        take: 10,
        include: {
          product: { select: { sku: true, name: true } },
          warehouse: { select: { code: true } },
          performedBy: { select: { name: true } },
        },
      }),
      prisma.notification.findMany({
        where: { orgId: session.orgId, isRead: false },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      prisma.supplier.count({ where: { orgId: session.orgId, isActive: true } }),
      // Archiving a product leaves its boxes in the bins, so say how many those are.
      prisma.inventory.aggregate({
        where: { product: { orgId: session.orgId, isArchived: true } },
        _sum: { quantity: true },
      }),
    ]);

    let totalUnits = 0;
    let lowStockCount = 0;
    let outOfStockCount = 0;
    const categoryTotals = new Map<string, { units: number; products: number }>();

    for (const p of products) {
      const qty = p.inventory.reduce((s, i) => s + i.quantity, 0);
      const reserved = p.inventory.reduce((s, i) => s + i.reservedQuantity, 0);
      const available = qty - reserved;
      totalUnits += qty;
      // A catalogue entry that was never stocked is not running out.
      const stocked = p.inventory.length > 0;
      if (stocked && available <= 0) {
        outOfStockCount += 1;
      }
      if (stocked && available <= p.minStockLevel) {
        lowStockCount += 1;
      }
      const catName = p.category?.name ?? "Uncategorized";
      const total = categoryTotals.get(catName) ?? { units: 0, products: 0 };
      categoryTotals.set(catName, { units: total.units + qty, products: total.products + 1 });
    }

    const totalCapacity = locations.reduce((s, l) => s + l.capacity, 0);
    const totalOccupied = locations.reduce(
      (s, l) => s + l.inventory.reduce((acc, i) => acc + i.quantity, 0),
      0
    );

    return apiSuccess({
      metrics: {
        totalProducts: products.length,
        totalUnits,
        lowStockProducts: lowStockCount,
        outOfStockProducts: outOfStockCount,
        activeSuppliers: supplierCount,
        warehouseUtilizationPct:
          totalCapacity > 0 ? Math.round((totalOccupied / totalCapacity) * 100) : 0,
      },
      stockByCategory: Array.from(categoryTotals.entries()).map(([category, total]) => ({
        category,
        ...total,
      })),
      archivedUnits: archivedStock._sum.quantity ?? 0,
      recentTransactions,
      alerts: unreadAlerts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
