import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createZoneSchema = z.object({
  kind: z.literal("zone"),
  code: z.string().trim().min(1).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(100),
  handlingType: z.enum(["STANDARD", "COLD", "HAZMAT", "HIGH_VALUE"]).default("STANDARD"),
});

const createLocationSchema = z.object({
  kind: z.literal("location"),
  zoneId: z.string().optional(),
  rack: z.string().trim().min(1).max(20).toUpperCase(),
  shelf: z.string().trim().min(1).max(20).toUpperCase(),
  bin: z.string().trim().min(1).max(20).toUpperCase(),
  capacity: z.number().int().min(1).max(100000).default(100),
});

const payloadSchema = z.discriminatedUnion("kind", [createZoneSchema, createLocationSchema]);

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "warehouses:read");
    const { id } = await context.params;

    const warehouse = await prisma.warehouse.findFirst({ where: { id, orgId: session.orgId } });
    if (!warehouse) {
      return apiError("Warehouse not found", 404);
    }

    const [zones, locations] = await Promise.all([
      prisma.warehouseZone.findMany({
        where: { warehouseId: id },
        orderBy: { code: "asc" },
      }),
      prisma.storageLocation.findMany({
        where: { warehouseId: id },
        orderBy: { code: "asc" },
        include: {
          zone: { select: { id: true, code: true, name: true, handlingType: true } },
          inventory: {
            include: {
              product: { select: { id: true, sku: true, name: true } },
            },
          },
          boxes: {
            where: { removedAt: null },
            select: { quantity: true, scannedAt: true, productId: true },
          },
        },
      }),
    ]);

    const enrichedLocations = locations.map((loc) => {
      const occupied = loc.inventory.reduce((sum, item) => sum + item.quantity, 0);
      return {
        ...loc,
        occupied,
        availableCapacity: Math.max(0, loc.capacity - occupied),
        occupancyPct: loc.capacity > 0 ? Math.min(100, Math.round((occupied / loc.capacity) * 100)) : 0,
      };
    });

    return apiSuccess({ warehouse, zones, locations: enrichedLocations });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "warehouses:write");
    const { id } = await context.params;

    const warehouse = await prisma.warehouse.findFirst({ where: { id, orgId: session.orgId } });
    if (!warehouse) {
      return apiError("Warehouse not found", 404);
    }

    const body = await request.json();
    const parsed = payloadSchema.parse(body);

    if (parsed.kind === "zone") {
      const existing = await prisma.warehouseZone.findUnique({
        where: { warehouseId_code: { warehouseId: id, code: parsed.code } },
      });
      if (existing) {
        return apiError("Zone code already exists in this warehouse", 409);
      }
      const zone = await prisma.warehouseZone.create({
        data: {
          warehouseId: id,
          code: parsed.code,
          name: parsed.name,
          handlingType: parsed.handlingType,
        },
      });
      return apiSuccess({ zone }, 201);
    }

    const parent = parsed.zoneId
      ? await prisma.warehouseZone.findFirst({ where: { id: parsed.zoneId, warehouseId: id } })
      : null;
    if (parsed.zoneId && !parent) {
      return apiError("Zone not found in this warehouse", 404);
    }
    const zonePrefix = parent?.code;
    const code = [zonePrefix, parsed.rack, parsed.shelf, parsed.bin].filter(Boolean).join("-");

    const existingLoc = await prisma.storageLocation.findUnique({
      where: { warehouseId_code: { warehouseId: id, code } },
    });
    if (existingLoc) {
      return apiError(`Location ${code} already exists in this warehouse`, 409);
    }

    const location = await prisma.storageLocation.create({
      data: {
        warehouseId: id,
        zoneId: parsed.zoneId ?? null,
        code,
        rack: parsed.rack,
        shelf: parsed.shelf,
        bin: parsed.bin,
        capacity: parsed.capacity,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "STORAGE_LOCATION_CREATED",
        entityType: "storage_location",
        entityId: location.id,
        metadata: { code: location.code, warehouseId: id },
      },
    });

    return apiSuccess({ location }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
