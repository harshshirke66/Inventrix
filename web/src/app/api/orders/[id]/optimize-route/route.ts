import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const session = await requireAuth(request, "orders:read");
    const { id } = await context.params;

    const order = await prisma.order.findFirst({
      where: { id, warehouse: { orgId: session.orgId } },
      include: {
        pickingTasks: {
          where: { status: { not: "COMPLETED" } },
          include: {
            location: { select: { code: true, rack: true, shelf: true, bin: true } },
          },
        },
      },
    });
    if (!order) {
      return apiError("Order not found", 404);
    }
    if (!order.pickingTasks.length) {
      return apiError("No pending picking tasks to optimize", 400);
    }

    const aiUrl = process.env.AI_SERVICE_URL || "http://localhost:8000";
    const aiKey = process.env.AI_SERVICE_API_KEY || "";

    let orderedTaskIds: string[] = [];
    let solver = "deterministic-rack-sort";
    let totalDistanceUnits: number | null = null;

    try {
      const res = await fetch(`${aiUrl}/optimize/picking-route`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-ai-key": aiKey,
        },
        body: JSON.stringify({
          stops: order.pickingTasks.map((t) => ({
            task_id: t.id,
            location_code: t.location.code,
            rack: t.location.rack,
            shelf: t.location.shelf,
            bin: t.location.bin,
          })),
        }),
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const json = (await res.json()) as {
          solver: string;
          ordered_task_ids: string[];
          total_distance_units: number;
        };
        if (Array.isArray(json.ordered_task_ids) && json.ordered_task_ids.length > 0) {
          orderedTaskIds = json.ordered_task_ids;
          solver = json.solver;
          totalDistanceUnits = json.total_distance_units;
        }
      }
    } catch {
      // Fallback below when AI service is unreachable
    }

    if (orderedTaskIds.length === 0) {
      orderedTaskIds = [...order.pickingTasks]
        .sort((a, b) => a.location.code.localeCompare(b.location.code))
        .map((t) => t.id);
    }

    await prisma.$transaction(
      orderedTaskIds.map((taskId, index) =>
        prisma.pickingTask.update({
          where: { id: taskId },
          data: { sequenceOrder: index + 1 },
        })
      )
    );

    return apiSuccess({
      orderId: order.id,
      solver,
      totalDistanceUnits,
      orderedTaskIds,
    });
  } catch (error) {
    return handleApiError(error);
  }
}
