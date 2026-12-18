import { randomUUID } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { validateLockerBarcode } from "@/lib/locker-codes";
import { callAiMisplaced } from "@/lib/misplaced-service";

const straySchema = z.object({
  warehouseId: z.string().min(1),
  productCode: z.string().min(2),
  foundLockerCode: z.string().min(2),
  confirmMove: z.boolean().default(false),
  notes: z.string().max(300).optional(),
});

/**
 * Layer 3: Worker-reported stray / lost-and-found item.
 * Looks up assigned locker, computes route back, and runs Hungarian matching
 * against open Missing Item Cases to auto-resolve them.
 */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const body = straySchema.parse(await request.json());

    const check = validateLockerBarcode(body.foundLockerCode, true);
    if (!check.valid) {
      return apiError(check.reason ?? "Invalid locker barcode", 422);
    }

    const foundLocker = await prisma.storageLocation.findFirst({
      where: {
        warehouseId: body.warehouseId,
        OR: [{ barcode: check.normalized }, { code: check.normalized }],
      },
    });
    if (!foundLocker) {
      return apiError(`Locker ${check.normalized} not found`, 404);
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
      return apiError(`Product "${body.productCode}" not found`, 404);
    }

    const assignedLocker = await prisma.storageLocation.findFirst({
      where: { warehouseId: body.warehouseId, assignedProductId: product.id },
    });

    const report = await prisma.strayReport.create({
      data: {
        orgId: session.orgId,
        warehouseId: body.warehouseId,
        productId: product.id,
        foundLocationId: foundLocker.id,
        reportedById: session.sub,
        status: "OPEN",
        notes: body.notes,
      },
    });

    // Run Hungarian matching across open stray reports & open missing cases
    const [openReports, openCases] = await Promise.all([
      prisma.strayReport.findMany({
        where: { orgId: session.orgId, warehouseId: body.warehouseId, status: "OPEN" },
        include: { foundLocation: { select: { row: true, col: true } } },
      }),
      prisma.missingCase.findMany({
        where: {
          orgId: session.orgId,
          warehouseId: body.warehouseId,
          status: { in: ["OPEN", "IN_PROGRESS"] },
        },
        include: { expectedLocation: { select: { row: true, col: true } } },
      }),
    ]);

    let matchedCaseId: string | null = null;
    if (openReports.length > 0 && openCases.length > 0) {
      const matchRes = await callAiMisplaced<{
        matches: Array<{ report_id: string; case_id: string; sku_id: string; distance: number }>;
      }>("/misplaced/match-stray", {
        stray_reports: openReports.map((r) => ({
          report_id: r.id,
          sku_id: r.productId,
          found_row: r.foundLocation.row ?? 0,
          found_col: r.foundLocation.col ?? 0,
        })),
        open_cases: openCases.map((c) => ({
          case_id: c.id,
          sku_id: c.productId,
          expected_row: c.expectedLocation.row ?? 0,
          expected_col: c.expectedLocation.col ?? 0,
        })),
      });

      for (const m of matchRes.matches) {
        if (m.report_id === report.id) {
          matchedCaseId = m.case_id;
        }
        await prisma.$transaction(async (tx) => {
          await tx.strayReport.update({
            where: { id: m.report_id },
            data: {
              status: body.confirmMove ? "RESOLVED" : "MATCHED",
              matchedCaseId: m.case_id,
              ...(body.confirmMove ? { resolvedAt: new Date() } : {}),
            },
          });
          await tx.missingCase.update({
            where: { id: m.case_id },
            data: {
              status: body.confirmMove ? "RESOLVED" : "IN_PROGRESS",
              foundLocationId: foundLocker.id,
              ...(body.confirmMove
                ? { resolvedById: session.sub, resolvedAt: new Date() }
                : {}),
            },
          });
        });
      }
    }

    // If confirmMove is true and we know the assigned locker, log TRANSFER & strengthen confusion graph
    if (body.confirmMove && assignedLocker) {
      await prisma.$transaction(async (tx) => {
        await tx.inventoryTransaction.create({
          data: {
            operationId: `stray-${randomUUID()}`,
            productId: product.id,
            warehouseId: body.warehouseId,
            fromLocationId: foundLocker.id,
            toLocationId: assignedLocker.id,
            type: "TRANSFER",
            quantity: 1,
            previousQty: 0,
            newQty: 1,
            performedById: session.sub,
            reason: `Stray item returned from ${foundLocker.code} to ${assignedLocker.code}`,
          },
        });
        if (foundLocker.assignedProductId && foundLocker.assignedProductId !== product.id) {
          const pair = [product.id, foundLocker.assignedProductId].sort();
          const a = pair[0]!;
          const b = pair[1]!;
          await tx.confusionEdge.upsert({
            where: {
              orgId_productAId_productBId: { orgId: session.orgId, productAId: a, productBId: b },
            },
            update: { weight: { increment: 0.5 } },
            create: { orgId: session.orgId, productAId: a, productBId: b, weight: 1.5 },
          });
        }
      });
    }

    const dist =
      assignedLocker && foundLocker.row !== null && assignedLocker.row !== null
        ? Math.abs((foundLocker.row ?? 0) - (assignedLocker.row ?? 0)) +
          Math.abs((foundLocker.col ?? 0) - (assignedLocker.col ?? 0))
        : null;

    return apiSuccess({
      reportId: report.id,
      matchedCaseId,
      product: { id: product.id, sku: product.sku, name: product.name },
      foundLocker: {
        id: foundLocker.id,
        code: foundLocker.code,
        row: foundLocker.row,
        col: foundLocker.col,
      },
      assignedLocker: assignedLocker
        ? {
            id: assignedLocker.id,
            code: assignedLocker.code,
            row: assignedLocker.row,
            col: assignedLocker.col,
          }
        : null,
      routeDistance: dist,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
