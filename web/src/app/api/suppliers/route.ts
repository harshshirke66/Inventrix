import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createSupplierSchema = z.object({
  name: z.string().trim().min(2).max(150),
  contactName: z.string().trim().max(100).optional(),
  email: z.string().trim().email().optional().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
  address: z.string().trim().max(300).optional(),
  reliabilityScore: z.number().min(0).max(5).default(1.0),
  leadTimeDays: z.number().int().min(1).max(365).default(7),
});

const linkProductSchema = z.object({
  action: z.literal("link_product"),
  supplierId: z.string().min(1),
  productId: z.string().min(1),
  supplierSku: z.string().trim().max(80).optional(),
  unitPrice: z.number().positive(),
  currency: z.string().trim().length(3).default("USD"),
  moq: z.number().int().min(1).default(1),
  leadTimeDays: z.number().int().min(1).default(7),
  isPreferred: z.boolean().default(false),
});

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "suppliers:read");
    const suppliers = await prisma.supplier.findMany({
      where: { orgId: session.orgId, isActive: true },
      orderBy: { name: "asc" },
      include: {
        supplierProducts: {
          include: {
            product: { select: { id: true, sku: true, name: true } },
          },
        },
      },
    });
    return apiSuccess({ suppliers });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "suppliers:write");
    const body = await request.json();

    if (body?.action === "link_product") {
      const parsed = linkProductSchema.parse(body);
      const [supplier, product] = await Promise.all([
        prisma.supplier.findFirst({ where: { id: parsed.supplierId, orgId: session.orgId } }),
        prisma.product.findFirst({ where: { id: parsed.productId, orgId: session.orgId } }),
      ]);
      if (!supplier || !product) {
        return apiError("Supplier or product not found", 404);
      }
      const link = await prisma.supplierProduct.upsert({
        where: {
          supplierId_productId: {
            supplierId: parsed.supplierId,
            productId: parsed.productId,
          },
        },
        update: {
          supplierSku: parsed.supplierSku ?? null,
          unitPrice: parsed.unitPrice,
          currency: parsed.currency,
          moq: parsed.moq,
          leadTimeDays: parsed.leadTimeDays,
          isPreferred: parsed.isPreferred,
        },
        create: {
          supplierId: parsed.supplierId,
          productId: parsed.productId,
          supplierSku: parsed.supplierSku ?? null,
          unitPrice: parsed.unitPrice,
          currency: parsed.currency,
          moq: parsed.moq,
          leadTimeDays: parsed.leadTimeDays,
          isPreferred: parsed.isPreferred,
        },
      });
      return apiSuccess({ supplierProduct: link }, 201);
    }

    const parsed = createSupplierSchema.parse(body);
    const existing = await prisma.supplier.findFirst({
      where: { orgId: session.orgId, isActive: true, name: { equals: parsed.name, mode: "insensitive" } },
    });
    if (existing) {
      return apiError("A supplier with this name already exists", 409);
    }

    const supplier = await prisma.supplier.create({
      data: {
        orgId: session.orgId,
        name: parsed.name,
        contactName: parsed.contactName || null,
        email: parsed.email || null,
        phone: parsed.phone || null,
        address: parsed.address || null,
        reliabilityScore: parsed.reliabilityScore,
        leadTimeDays: parsed.leadTimeDays,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "SUPPLIER_CREATED",
        entityType: "supplier",
        entityId: supplier.id,
      },
    });

    return apiSuccess({ supplier }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
