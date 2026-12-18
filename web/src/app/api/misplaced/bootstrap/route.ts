import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { seedMisplacedDemo } from "@/lib/misplaced-service";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const { warehouseId } = await seedMisplacedDemo(session.orgId);

    const [warehouse, lockers, products, cases, strayReports, attempts] = await Promise.all([
      prisma.warehouse.findUniqueOrThrow({
        where: { id: warehouseId },
        select: { id: true, code: true, name: true },
      }),
      prisma.storageLocation.findMany({
        where: { warehouseId },
        orderBy: { code: "asc" },
        include: {
          zone: { select: { name: true, code: true } },
          assignedProduct: { select: { id: true, sku: true, barcode: true, name: true } },
          inventory: {
            select: { productId: true, quantity: true, lastVerifiedAt: true },
          },
        },
      }),
      prisma.product.findMany({
        where: { orgId: session.orgId, sku: { startsWith: "DM-" } },
        orderBy: { sku: "asc" },
        take: 100,
        select: { id: true, sku: true, barcode: true, name: true, brand: true, size: true },
      }),
      prisma.missingCase.findMany({
        where: { orgId: session.orgId, warehouseId },
        orderBy: { reportedAt: "desc" },
        include: {
          product: { select: { id: true, sku: true, barcode: true, name: true } },
          expectedLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
          foundLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
        },
      }),
      prisma.strayReport.findMany({
        where: { orgId: session.orgId, warehouseId },
        orderBy: { createdAt: "desc" },
        take: 20,
        include: {
          product: { select: { id: true, sku: true, barcode: true, name: true } },
          foundLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
        },
      }),
      prisma.misplacementAttempt.findMany({
        where: { orgId: session.orgId, warehouseId },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: {
          product: { select: { sku: true, name: true } },
          scannedLocation: { select: { code: true } },
          expectedLocation: { select: { code: true } },
        },
      }),
    ]);

    return apiSuccess({
      warehouse,
      lockers,
      products,
      cases,
      strayReports,
      attempts,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
