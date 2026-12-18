import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(150),
  contactName: z.string().trim().max(100).optional(),
  email: z.string().trim().toLowerCase().email().or(z.literal("")),
  phone: z.string().trim().max(40).optional(),
});

/** Corrects a vendor's details. A new email also becomes the one they sign in with. */
export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "suppliers:write");
    const { id } = await context.params;
    const body = updateSchema.parse(await request.json());
    const supplier = await prisma.supplier.findFirst({
      where: { id, orgId: session.orgId, isActive: true },
    });
    if (!supplier) return apiError("Supplier not found", 404);

    if (supplier.userId) {
      if (!body.email) return apiError("This vendor signs in with their email", 400);
      const taken = await prisma.user.findUnique({ where: { email: body.email } });
      if (taken && taken.id !== supplier.userId) {
        return apiError("That email already has an account", 409);
      }
    }

    await prisma.$transaction([
      prisma.supplier.update({
        where: { id },
        data: {
          name: body.name,
          contactName: body.contactName || null,
          email: body.email || null,
          phone: body.phone || null,
        },
      }),
      prisma.user.updateMany({
        where: { id: supplier.userId ?? "", orgId: session.orgId, role: "VENDOR" },
        data: { email: body.email || undefined, name: body.contactName || body.name },
      }),
    ]);
    return apiSuccess({ id });
  } catch (error) {
    return handleApiError(error);
  }
}

/**
 * Removes a vendor and their sign-in. One with past orders is only hidden,
 * so that those orders stay on record.
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "suppliers:write");
    const { id } = await context.params;
    const supplier = await prisma.supplier.findFirst({
      where: { id, orgId: session.orgId },
      include: {
        _count: { select: { purchaseOrders: true, supplierCalls: true, quotations: true } },
      },
    });
    if (!supplier) return apiError("Supplier not found", 404);
    const hasHistory = Object.values(supplier._count).some((n) => n > 0);

    await prisma.$transaction([
      hasHistory
        ? prisma.supplier.update({ where: { id }, data: { isActive: false, userId: null } })
        : prisma.supplier.delete({ where: { id } }),
      prisma.supplierProduct.deleteMany({ where: { supplierId: id } }),
      // Frees the email address, so the same person can be added again.
      prisma.user.deleteMany({
        where: { id: supplier.userId ?? "", orgId: session.orgId, role: "VENDOR" },
      }),
      prisma.auditLog.create({
        data: {
          userId: session.sub,
          action: "SUPPLIER_DELETED",
          entityType: "supplier",
          entityId: id,
          metadata: { name: supplier.name },
        },
      }),
    ]);
    return apiSuccess({ keptHistory: hasHistory });
  } catch (error) {
    return handleApiError(error);
  }
}
