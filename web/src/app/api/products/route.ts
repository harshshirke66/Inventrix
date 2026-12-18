import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { applyStockOperation, InventoryError } from "@/lib/inventory-service";
import { generateBarcode, generateSku } from "@/lib/product-codes";

const createProductSchema = z.object({
  sku: z.string().trim().min(2).max(60).toUpperCase().optional(),
  weight: z.number().positive().max(1_000_000).optional(),
  weightUnit: z.string().trim().min(1).max(12).default("kg"),
  // A small JPEG, PNG or WebP as a data URL; the form shrinks photos before sending.
  photo: z
    .string()
    .max(1_000_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/)
    .optional(),
  stock: z.object({ locationId: z.string().min(1), quantity: z.number().int().min(1) }).optional(),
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
    const session = await requireAuth(request, "products:read");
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
      orgId: session.orgId,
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
        // Low stock depends on a sum over bins, so that filter pages in memory below.
        ...(lowStockOnly ? {} : { skip: (page - 1) * pageSize, take: pageSize }),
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
    const matching = lowStockOnly ? enriched.length : total;

    return apiSuccess({
      products: lowStockOnly ? enriched.slice((page - 1) * pageSize, page * pageSize) : enriched,
      pagination: {
        page,
        pageSize,
        total: matching,
        totalPages: Math.max(1, Math.ceil(matching / pageSize)),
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

    // Both codes are optional for the person adding the product, never for the record.
    const sku = parsed.sku ?? generateSku();
    const barcode = parsed.barcode || generateBarcode();

    const existingSku = await prisma.product.findFirst({
      where: { orgId: session.orgId, sku },
    });
    if (existingSku) {
      return apiError(`SKU ${sku} already exists`, 409);
    }

    const existingBarcode = await prisma.product.findFirst({
      where: { orgId: session.orgId, barcode },
    });
    if (existingBarcode) {
      return apiError(`Barcode ${barcode} is already assigned to another product`, 409);
    }

    if (parsed.categoryId) {
      const category = await prisma.category.findFirst({
        where: { id: parsed.categoryId, orgId: session.orgId },
      });
      if (!category) {
        return apiError("Category not found", 404);
      }
    }

    // One transaction, so a bad bin never leaves a half-added product behind.
    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          orgId: session.orgId,
          sku,
          barcode,
          name: parsed.name,
          description: parsed.description || null,
          weight: parsed.weight ?? null,
          weightUnit: parsed.weightUnit,
          categoryId: parsed.categoryId || null,
          unitOfMeasure: parsed.unitOfMeasure,
          imageUrl: parsed.imageUrl || null,
          minStockLevel: parsed.minStockLevel,
          reorderQuantity: parsed.reorderQuantity,
        },
      });
      if (parsed.photo) {
        const [header, base64] = parsed.photo.split(",") as [string, string];
        await tx.productPhoto.create({
          data: {
            productId: created.id,
            mime: header.slice("data:".length, header.indexOf(";")),
            data: Buffer.from(base64, "base64"),
          },
        });
      }
      if (parsed.stock) {
        await applyStockOperation(tx, {
          operationId: `opening-${created.id}`,
          productId: created.id,
          type: "INWARD",
          quantity: parsed.stock.quantity,
          locationId: parsed.stock.locationId,
          reason: "Opening stock",
          performedById: session.sub,
          orgId: session.orgId,
        });
      }
      return tx.product.update({
        where: { id: created.id },
        data: parsed.photo ? { imageUrl: `/api/products/${created.id}/photo` } : {},
        include: { category: { select: { id: true, name: true } } },
      });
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
    if (error instanceof InventoryError) {
      return apiError(error.message, error.statusCode);
    }
    return handleApiError(error);
  }
}
