import QRCode from "qrcode";
import { prisma } from "@/lib/db";
import { apiError, handleApiError } from "@/lib/api-response";
import {
  documentsFor,
  isDocumentKind,
  mayOpen,
  publicOrigin,
  renderDocument,
} from "@/lib/documents";

/** One paper of one order, opened with the signed link from an email, the website or the app. */
export async function GET(
  request: Request,
  context: { params: Promise<{ id: string; kind: string }> }
) {
  try {
    const { id, kind } = await context.params;
    const token = new URL(request.url).searchParams.get("t") ?? "";
    if (!(await mayOpen(token, id))) return apiError("This link is not valid any more", 401);
    const order = await prisma.purchaseOrder.findUnique({
      where: { id },
      include: {
        supplier: true,
        items: { include: { product: { select: { sku: true, name: true, unitOfMeasure: true } } } },
      },
    });
    if (!order || !isDocumentKind(kind) || !documentsFor(order).includes(kind)) {
      return apiError("There is no such document for this order yet", 404);
    }
    const buyer = await prisma.user.findFirst({
      where: { orgId: order.supplier.orgId, role: "ADMIN" },
      orderBy: { createdAt: "asc" },
      select: { name: true, email: true },
    });
    const code = await QRCode.toString(
      `${publicOrigin(request.url)}/api/documents/${id}/verify?t=${token}`,
      { type: "svg", margin: 0 }
    );
    const html = renderDocument(
      kind,
      { ...order, buyer, items: order.items.map((i) => ({ ...i, unitPrice: Number(i.unitPrice) })) },
      code
    );
    return new Response(html, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        // The link is the key, so it must not leak to other sites or search engines.
        "Referrer-Policy": "no-referrer",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
