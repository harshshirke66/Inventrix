/**
 * One-time move of data created before workspaces existed. Run after `prisma db push`:
 *
 *   npx tsx prisma/assign-workspaces.ts          shows what would change
 *   npx tsx prisma/assign-workspaces.ts --apply  writes it
 *
 * Every existing account gets its own workspace, and each record goes to whoever created
 * it according to the audit log (the oldest account when the log does not say).
 */
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const apply = process.argv.includes("--apply");

async function main() {
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  const oldest = users[0];
  if (!oldest) {
    console.log("No accounts yet, nothing to do.");
    return;
  }
  const orgOf = new Map(users.map((u) => [u.id, u.orgId || u.id]));
  const fallback = orgOf.get(oldest.id)!;

  for (const user of users.filter((u) => !u.orgId)) {
    console.log(`account   ${user.email}: own workspace, role ${user.role} -> ADMIN`);
    if (apply) {
      await prisma.user.update({ where: { id: user.id }, data: { orgId: user.id, role: "ADMIN" } });
    }
  }

  const created = await prisma.auditLog.findMany({
    where: { action: { in: ["WAREHOUSE_CREATED", "WAREHOUSE_ONBOARDED", "PRODUCT_CREATED", "CATEGORY_CREATED", "SUPPLIER_CREATED"] } },
    select: { userId: true, entityId: true },
  });
  const creator = new Map(created.map((log) => [log.entityId, log.userId]));
  const owner = (id: string) => orgOf.get(creator.get(id) ?? "") ?? fallback;
  const email = (orgId: string) => users.find((u) => orgOf.get(u.id) === orgId)?.email;
  const where = { orgId: "" };

  for (const w of await prisma.warehouse.findMany({ where })) {
    console.log(`warehouse ${w.code} ${w.name} -> ${email(owner(w.id))}`);
    if (apply) await prisma.warehouse.update({ where: { id: w.id }, data: { orgId: owner(w.id) } });
  }
  for (const p of await prisma.product.findMany({ where })) {
    console.log(`product   ${p.sku} -> ${email(owner(p.id))}`);
    if (apply) await prisma.product.update({ where: { id: p.id }, data: { orgId: owner(p.id) } });
  }
  for (const c of await prisma.category.findMany({ where })) {
    console.log(`category  ${c.name} -> ${email(owner(c.id))}`);
    if (apply) await prisma.category.update({ where: { id: c.id }, data: { orgId: owner(c.id) } });
  }
  for (const s of await prisma.supplier.findMany({ where })) {
    console.log(`supplier  ${s.name} -> ${email(owner(s.id))}`);
    if (apply) await prisma.supplier.update({ where: { id: s.id }, data: { orgId: owner(s.id) } });
  }
  // Old alerts can be raised again by the next stock movement.
  if (apply) await prisma.notification.deleteMany({ where });

  // Stock recorded by one account against another account's product or bin.
  const stock = await prisma.inventory.findMany({
    include: { product: true, location: { include: { warehouse: true } } },
  });
  for (const row of stock) {
    if (owner(row.productId) !== owner(row.location.warehouseId)) {
      console.log(`WARNING   ${row.product.sku} is stocked in ${row.location.warehouse.code} of another account`);
    }
  }
  if (!apply) console.log("\nNothing was changed. Run again with --apply to write this.");
}

main().finally(() => prisma.$disconnect());
