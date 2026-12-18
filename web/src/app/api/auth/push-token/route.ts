import { z } from "zod";
import { prisma } from "@/lib/db";
import { apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";

const bodySchema = z.object({
  token: z
    .string()
    .max(200)
    .regex(/^Expo(nent)?PushToken\[.+\]$/)
    .nullable(),
});

/** The signed-in person's phone says where its notifications go, or null to stop them. */
export async function POST(request: Request) {
  try {
    const session = await requireAuth(request);
    const { token } = bodySchema.parse(await request.json());
    await prisma.$transaction([
      // One phone rings for one account: whoever signed in on it last.
      ...(token
        ? [prisma.user.updateMany({ where: { pushToken: token }, data: { pushToken: null } })]
        : []),
      prisma.user.update({ where: { id: session.sub }, data: { pushToken: token } }),
    ]);
    return apiSuccess({ saved: Boolean(token) });
  } catch (error) {
    return handleApiError(error);
  }
}
