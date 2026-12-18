import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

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
