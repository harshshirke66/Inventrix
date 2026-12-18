import { prisma } from "@/lib/db";
import { apiError, apiSuccess, handleApiError, requireAuth } from "@/lib/api-response";
import { hashPassword } from "@/lib/password";
import { generateTempPassword } from "@/lib/temp-password";
import { sendInvites } from "@/lib/mailer";

/** Gives a supplier their own sign-in, or a new temporary password if they have one. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireAuth(request, "suppliers:write");
    const { id } = await context.params;
    const supplier = await prisma.supplier.findFirst({
      where: { id, orgId: session.orgId, isActive: true },
    });
    if (!supplier) return apiError("Supplier not found", 404);
    const email = supplier.email?.trim().toLowerCase();
    if (!email) return apiError("Add an email address for this supplier first", 400);

    const password = generateTempPassword();
    const passwordHash = await hashPassword(password);
    const name = supplier.contactName || supplier.name;

    if (supplier.userId) {
      await prisma.user.update({
        where: { id: supplier.userId },
        data: { passwordHash, mustChangePassword: true, isActive: true },
      });
    } else {
      if (await prisma.user.findUnique({ where: { email } })) {
        return apiError("That email already has an account. Use a different one.", 409);
      }
      await prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email,
            name,
            role: "VENDOR",
            orgId: session.orgId,
            passwordHash,
            mustChangePassword: true,
          },
        });
        await tx.supplier.update({ where: { id }, data: { userId: user.id } });
      });
    }

    // The sign-in is by the account's address, even if the supplier's was edited since.
    const account = await prisma.user.findFirstOrThrow({
      where: { email: supplier.userId ? undefined : email, id: supplier.userId ?? undefined },
      select: { email: true },
    });
    const sent = await sendInvites(
      [{ name, email: account.email, password, appOnly: true }],
      new URL("/login", request.url).toString(),
      { reset: Boolean(supplier.userId) }
    );
    return apiSuccess({
      email: account.email,
      temporaryPassword: password,
      emailed: sent.has(account.email),
    });
  } catch (error) {
    return handleApiError(error);
  }
}
