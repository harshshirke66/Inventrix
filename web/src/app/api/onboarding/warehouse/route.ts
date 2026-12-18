import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { buildOnboardingBins } from "@/lib/onboarding-service";
import {
  buildLayoutBins,
  ELEMENT_TYPES,
  layoutProblem,
  MAX_ELEMENTS,
  STORAGE_ZONES,
  type StorageType,
} from "@/lib/warehouse-layout";

const percent = z.number().min(0).max(100);

const layoutSchema = z.object({
  aspect: z.number().min(0.4).max(3),
  elements: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        type: z.enum(ELEMENT_TYPES),
        label: z.string().trim().min(1).max(20),
        name: z.string().max(40).optional(),
        x: percent,
        y: percent,
        w: percent,
        h: percent,
        shelves: z.number().int().min(1).max(20),
        bins: z.number().int().min(1).max(20),
      })
    )
    .min(1)
    .max(MAX_ELEMENTS),
});

const onboardingSchema = z.object({
  warehouseCode: z.string().trim().min(2).max(20).toUpperCase(),
  warehouseName: z.string().trim().min(2).max(120),
  address: z.string().trim().max(300).optional(),
  areaSqFt: z.number().int().min(100).max(10000000).optional(),
  // Either a 2D layout or the three rack counts must be given.
  layout: layoutSchema.optional(),
  rackCount: z.number().int().min(1).max(50).optional(),
  shelvesPerRack: z.number().int().min(1).max(20).optional(),
  binsPerShelf: z.number().int().min(1).max(20).optional(),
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

    const existing = await prisma.warehouse.findFirst({
      where: { orgId: session.orgId, code: parsed.warehouseCode },
    });
    if (existing) {
      return apiError(`Warehouse code ${parsed.warehouseCode} already exists`, 409);
    }

    const { layout, rackCount, shelvesPerRack, binsPerShelf } = parsed;

    let bins: Array<{
      type: StorageType;
      code: string;
      rack: string;
      shelf: string;
      bin: string;
      capacity: number;
    }>;
    let truncated = false;
    const zoneTypes = new Set<StorageType>(["rack"]);

    if (layout) {
      const problem = layoutProblem(layout);
      if (problem) return apiError(problem, 422);
      bins = buildLayoutBins(layout, parsed.defaultBinCapacity, parsed.fridgeCapacity);
      bins.forEach((b) => zoneTypes.add(b.type));
    } else {
      if (!rackCount || !shelvesPerRack || !binsPerShelf) {
        return apiError("Rack, shelf and bin counts are required", 422);
      }
      const built = buildOnboardingBins({ ...parsed, rackCount, shelvesPerRack, binsPerShelf });
      truncated = built.truncated;
      bins = built.bins.map(({ zoneKey, ...b }) => ({
        ...b,
        type: zoneKey === "COLD" ? "cold" : "rack",
      }));
      if (parsed.hasColdStorage) zoneTypes.add("cold");
      if (parsed.hasHazmatZone) zoneTypes.add("hazmat");
      if (parsed.hasHighValueZone) zoneTypes.add("high_value");
    }

    const result = await prisma.$transaction(async (tx) => {
      const warehouse = await tx.warehouse.create({
        data: {
          orgId: session.orgId,
          code: parsed.warehouseCode,
          name: parsed.warehouseName,
          address: parsed.address || null,
          ...(layout ? { layout } : {}),
        },
      });

      const zoneIds = new Map<StorageType, string>();
      for (const type of zoneTypes) {
        const { code, name, handlingType } = STORAGE_ZONES[type];
        const zone = await tx.warehouseZone.create({
          data: { warehouseId: warehouse.id, code, name, handlingType },
        });
        zoneIds.set(type, zone.id);
      }

      await tx.storageLocation.createMany({
        data: bins.map(({ type, ...b }) => ({
          ...b,
          warehouseId: warehouse.id,
          zoneId: zoneIds.get(type),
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
            source: layout ? "floor_map" : "manual",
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
