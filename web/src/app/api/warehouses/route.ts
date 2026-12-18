import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createWarehouseSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).optional(),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "warehouses:read");
    const warehouses = await prisma.warehouse.findMany({
      where: { orgId: session.orgId },
      orderBy: { name: "asc" },
      include: {
        zones: { orderBy: { code: "asc" } },
        locations: {
          include: {
            inventory: {
              select: { quantity: true, reservedQuantity: true },
            },
          },
        },
      },
    });

    const formatted = warehouses.map((wh) => {
      const totalCapacity = wh.locations.reduce((sum, loc) => sum + loc.capacity, 0);
      const totalOccupied = wh.locations.reduce(
        (sum, loc) => sum + loc.inventory.reduce((s, inv) => s + inv.quantity, 0),
        0
      );
      return {
        id: wh.id,
        code: wh.code,
        name: wh.name,
        address: wh.address,
        isActive: wh.isActive,
        zoneCount: wh.zones.length,
        locationCount: wh.locations.length,
        totalCapacity,
        totalOccupied,
        utilizationPct: totalCapacity > 0 ? Math.round((totalOccupied / totalCapacity) * 100) : 0,
        zones: wh.zones,
      };
    });

    return apiSuccess({ warehouses: formatted });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "warehouses:write");
    const body = await request.json();
    const parsed = createWarehouseSchema.parse(body);

    const existing = await prisma.warehouse.findFirst({
      where: { orgId: session.orgId, code: parsed.code },
    });
    if (existing) {
      return apiError("Warehouse code already exists", 409);
    }

    const warehouse = await prisma.warehouse.create({
      data: {
        orgId: session.orgId,
        code: parsed.code,
        name: parsed.name,
        address: parsed.address ?? null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "WAREHOUSE_CREATED",
        entityType: "warehouse",
        entityId: warehouse.id,
      },
    });

    return apiSuccess({ warehouse }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
