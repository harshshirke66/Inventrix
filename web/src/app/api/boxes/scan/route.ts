import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const scanSchema = z.object({ code: z.string().trim().min(3).max(80).toUpperCase() });

/** A worker scanning a box in. Scanning the same box again changes nothing and says so. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "inventory:write");
    const { code } = scanSchema.parse(await request.json());

    const where = { code, product: { orgId: session.orgId } };
    const found = await prisma.stockBox.findFirst({ where, select: { id: true, removedAt: true } });
    if (!found) {
      return apiError("No box has this code", 404);
    }
    if (found.removedAt) {
      return apiError("This box has already left the warehouse", 409);
    }

    // Conditional, so two phones scanning at once cannot both count it.
    const { count } = await prisma.stockBox.updateMany({
      where: { id: found.id, scannedAt: null },
      data: { scannedAt: new Date() },
    });
    if (count) {
      await prisma.auditLog.create({
        data: {
          userId: session.sub,
          action: "BOX_SCANNED_IN",
          entityType: "stock_box",
          entityId: found.id,
        },
      });
    }

    const box = await prisma.stockBox.findUniqueOrThrow({
      where: { id: found.id },
      include: {
        product: { select: { id: true, name: true, sku: true, unitOfMeasure: true } },
        location: {
          select: { code: true, warehouse: { select: { id: true, code: true, name: true } } },
        },
      },
    });
    return apiSuccess({ box, alreadyScanned: count === 0 });
  } catch (error) {
    return handleApiError(error);
  }
}
