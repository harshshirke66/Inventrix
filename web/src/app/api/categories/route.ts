import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const createCategorySchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(300).optional(),
});

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function GET(request: Request) {
  try {
    const session = await requireAuth(request, "products:read");
    const categories = await prisma.category.findMany({
      where: { orgId: session.orgId },
      orderBy: { name: "asc" },
      include: { _count: { select: { products: true } } },
    });
    return apiSuccess({ categories });
  } catch (error) {
    return handleApiError(error);
  }
}

export async function POST(request: Request) {
  try {
    const session = await requireAuth(request, "products:write");
    const body = await request.json();
    const parsed = createCategorySchema.parse(body);
    const slug = toSlug(parsed.name);

    const existing = await prisma.category.findFirst({
      where: { orgId: session.orgId, OR: [{ name: parsed.name }, { slug }] },
    });
    if (existing) {
      return apiError("Category already exists", 409);
    }

    const category = await prisma.category.create({
      data: {
        orgId: session.orgId,
        name: parsed.name,
        slug,
        description: parsed.description ?? null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: session.sub,
        action: "CATEGORY_CREATED",
        entityType: "category",
        entityId: category.id,
      },
    });

    return apiSuccess({ category }, 201);
  } catch (error) {
    return handleApiError(error);
  }
}
