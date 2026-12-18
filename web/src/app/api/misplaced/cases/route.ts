import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:read");
    // The website asks per warehouse; the phone app wants every case in the workspace.
    const warehouseId = new URL(request.url).searchParams.get("warehouseId") ?? undefined;
    const cases = await prisma.missingCase.findMany({
      where: { orgId: session.orgId, warehouseId },
      orderBy: { reportedAt: "desc" },
      take: 30,
      include: {
        product: { select: { id: true, sku: true, name: true } },
        expectedLocation: { select: { id: true, code: true } },
        foundLocation: { select: { id: true, code: true } },
      },
    });
    return apiSuccess({ cases });
  } catch (error) {
    return handleApiError(error);
  }
}

const reportSchema = z.object({
  productId: z.string().min(1),
  locationId: z.string().min(1),
});

/** Reports a product missing from a bin the records say it is in. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const { productId, locationId } = reportSchema.parse(await request.json());

    const held = await prisma.inventory.findFirst({
      where: {
        productId,
        locationId,
        quantity: { gt: 0 },
        product: { orgId: session.orgId },
        location: { warehouse: { orgId: session.orgId } },
      },
      select: {
        product: { select: { name: true } },
        location: { select: { code: true, warehouseId: true } },
      },
    });
    if (!held) return apiError("That product is not recorded in that bin", 404);

    const open = await prisma.missingCase.findFirst({
      where: {
        orgId: session.orgId,
        productId,
        expectedLocationId: locationId,
        status: { in: ["OPEN", "IN_PROGRESS"] },
      },
      select: { id: true },
    });
    if (open) return apiSuccess({ case: open });

    const created = await prisma.missingCase.create({
      data: {
        orgId: session.orgId,
        warehouseId: held.location.warehouseId,
        productId,
        expectedLocationId: locationId,
        reportedById: session.sub,
      },
      select: { id: true },
    });
    await prisma.notification.create({
      data: {
        orgId: session.orgId,
        roleTarget: "WAREHOUSE_MANAGER",
        type: "MISPLACED_CASE",
        title: `Missing item: ${held.product.name}`,
        message: `Not found in ${held.location.code}.`,
      },
    });
    return apiSuccess({ case: created }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
