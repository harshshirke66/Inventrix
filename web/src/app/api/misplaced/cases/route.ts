import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createCaseSchema = z.object({
  warehouseId: z.string().min(1),
  productId: z.string().min(1),
  expectedLocationId: z.string().min(1),
  notes: z.string().max(300).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    const cases = await prisma.missingCase.findMany({
      where: { orgId: session.orgId },
      orderBy: { reportedAt: "desc" },
      include: {
        product: { select: { id: true, sku: true, barcode: true, name: true } },
        expectedLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
        foundLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
      },
    });
    return apiSuccess({ cases });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const body = createCaseSchema.parse(await request.json());

    const created = await prisma.missingCase.create({
      data: {
        orgId: session.orgId,
        warehouseId: body.warehouseId,
        productId: body.productId,
        expectedLocationId: body.expectedLocationId,
        reportedById: session.sub,
        status: "OPEN",
        notes: body.notes ?? "Reported missing during picking/audit.",
      },
      include: {
        product: { select: { id: true, sku: true, barcode: true, name: true } },
        expectedLocation: { select: { id: true, code: true, barcode: true, row: true, col: true } },
      },
    });

    await prisma.notification.create({
      data: {
        orgId: session.orgId,
        roleTarget: "WAREHOUSE_MANAGER",
        type: "MISPLACED_CASE",
        title: `Missing Item Case: ${created.product.name}`,
        message: `Expected at ${created.expectedLocation.code}. AI Detective heatmap ready.`,
      },
    });

    return apiSuccess({ case: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
