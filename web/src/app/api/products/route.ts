import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createProductSchema = z.object({
  sku: z.string().trim().min(2).max(60).toUpperCase(),
  barcode: z.string().trim().min(3).max(80).optional().or(z.literal("")),
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  categoryId: z.string().optional().or(z.literal("")),
  unitOfMeasure: z.string().trim().min(1).max(30).default("UNIT"),
  imageUrl: z.string().trim().url().optional().or(z.literal("")),
  minStockLevel: z.number().int().min(0).default(10),
  reorderQuantity: z.number().int().min(1).default(50),
});

export async function GET(request: Request) {
  try {
    await requireAuth(request, "products:read");
    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search")?.trim() ?? "";
    const categoryId = searchParams.get("categoryId")?.trim() ?? "";
    const includeArchived = searchParams.get("includeArchived") === "true";
    const lowStockOnly = searchParams.get("lowStockOnly") === "true";
    const sortBy = searchParams.get("sortBy") ?? "name";
    const sortDir = searchParams.get("sortDir") === "desc" ? "desc" : "asc";
    const page = Math.max(1, Number(searchParams.get("page") ?? 1));
    const pageSize = Math.min(100, Math.max(1, Number(searchParams.get("pageSize") ?? 25)));

    const where = {
      ...(includeArchived ? {} : { isArchived: false }),
      ...(categoryId ? { categoryId } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { sku: { contains: search, mode: "insensitive" as const } },
              { barcode: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const orderBy =
      sortBy === "createdAt"
        ? { createdAt: sortDir as "asc" | "desc" }
        : sortBy === "sku"
          ? { sku: sortDir as "asc" | "desc" }
          : { name: sortDir as "asc" | "desc" };

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy,
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          category: { select: { id: true, name: true } },
          inventory: {
            include: {
              location: {
                select: {
                  id: true,
                  code: true,
                  warehouse: { select: { id: true, code: true, name: true } },
                },
              },
            },
          },
          supplierProducts: {
            include: {
              supplier: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.product.count({ where }),
    ]);

    const enriched = products
      .map((p) => {
        const totalStock = p.inventory.reduce((sum, inv) => sum + inv.quantity, 0);
        const reservedStock = p.inventory.reduce((sum, inv) => sum + inv.reservedQuantity, 0);
        const availableStock = totalStock - reservedStock;
        return {
          ...p,
          totalStock,
          reservedStock,
          availableStock,
          isLowStock: availableStock <= p.minStockLevel,
          isOutOfStock: availableStock <= 0,
        };
      })
      .filter((p) => (lowStockOnly ? p.isLowStock : true));

    return apiSuccess({
      products: enriched,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "products:write");
    const body = await request.json();
    const parsed = createProductSchema.parse(body);

    const barcode = parsed.barcode ? parsed.barcode : null;

    const existingSku = await prisma.product.findUnique({ where: { sku: parsed.sku } });
    if (existingSku) {
      return apiError(`SKU ${parsed.sku} already exists`, 409);
    }

    if (barcode) {
      const existingBarcode = await prisma.product.findUnique({ where: { barcode } });
      if (existingBarcode) {
        return apiError(`Barcode ${barcode} is already assigned to another product`, 409);
      }
    }

    const product = await prisma.product.create({
      data: {
        sku: parsed.sku,
        barcode,
        name: parsed.name,
        description: parsed.description || null,
        categoryId: parsed.categoryId || null,
        unitOfMeasure: parsed.unitOfMeasure,
        imageUrl: parsed.imageUrl || null,
        minStockLevel: parsed.minStockLevel,
        reorderQuantity: parsed.reorderQuantity,
      },
      include: { category: { select: { id: true, name: true } } },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "PRODUCT_CREATED",
        entityType: "product",
        entityId: product.id,
        metadata: { sku: product.sku, barcode: product.barcode },
      },
    });

    return apiSuccess({ product }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
