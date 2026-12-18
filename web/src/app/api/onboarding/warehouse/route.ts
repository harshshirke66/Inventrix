import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { buildOnboardingBins } from "@/lib/onboarding-service";

const onboardingSchema = z.object({
  warehouseCode: z.string().trim().min(2).max(20).toUpperCase(),
  warehouseName: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).optional(),
  areaSqFt: z.number().int().min(100).max(10000000).optional(),
  rackCount: z.number().int().min(1).max(50),
  shelvesPerRack: z.number().int().min(1).max(20),
  binsPerShelf: z.number().int().min(1).max(20),
  defaultBinCapacity: z.number().int().min(1).max(100000).default(100),
  hasColdStorage: z.boolean().default(false),
  fridgeCount: z.number().int().min(0).max(50).default(0),
  fridgeCapacity: z.number().int().min(1).max(100000).default(50),
  hasHazmatZone: z.boolean().default(false),
  hasHighValueZone: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "warehouses:write");
    const body = await request.json();
    const parsed = onboardingSchema.parse(body);

    const existing = await prisma.warehouse.findUnique({
      where: { code: parsed.warehouseCode },
    });
    if (existing) {
      return apiError(`Warehouse code ${parsed.warehouseCode} already exists`, 409);
    }

    const { bins, truncated } = buildOnboardingBins(parsed);

    const result = await prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.create({
        data: {
          code: parsed.warehouseCode,
          name: parsed.warehouseName,
          address: parsed.address || null,
        },
      });

      const stdZone = await tx.warehouseZone.create({
        data: {
          warehouseId: warehouse.id,
          code: "STD",
          name: "General Storage",
          handlingType: "STANDARD",
        },
      });

      const coldZone = parsed.hasColdStorage
        ? await tx.warehouseZone.create({
            data: {
              warehouseId: warehouse.id,
              code: "COLD",
              name: "Cold Storage & Fridges",
              handlingType: "COLD",
            },
          })
        : null;

      if (parsed.hasHazmatZone) {
        await tx.warehouseZone.create({
          data: {
            warehouseId: warehouse.id,
            code: "HAZ",
            name: "Hazardous Materials",
            handlingType: "HAZMAT",
          },
        });
      }

      if (parsed.hasHighValueZone) {
        await tx.warehouseZone.create({
          data: {
            warehouseId: warehouse.id,
            code: "HV",
            name: "High-Value Secured",
            handlingType: "HIGH_VALUE",
          },
        });
      }

      await tx.storageLocation.createMany({
        data: bins.map((b) => ({
          warehouseId: warehouse.id,
          zoneId: b.zoneKey === "COLD" && coldZone ? coldZone.id : stdZone.id,
          code: b.code,
          rack: b.rack,
          shelf: b.shelf,
          bin: b.bin,
          capacity: b.capacity,
        })),
      });

      await tx.auditLog.create({
        data: {
          userId: session.sub,
          action: "WAREHOUSE_ONBOARDED",
          entityType: "warehouse",
          entityId: warehouse.id,
          metadata: {
            areaSqFt: parsed.areaSqFt ?? null,
            binsCreated: bins.length,
            truncated,
          },
        },
      });

      return { warehouse, binsCreated: bins.length, truncated };
    });

    return apiSuccess(result, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
