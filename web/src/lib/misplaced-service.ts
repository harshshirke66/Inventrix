import { randomUUID } from "node:crypto";
import { prisma } from "@/lib/db";
import { formatLockerBarcode, formatLockerCode } from "@/lib/locker-codes";

const AI_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";
const AI_KEY = process.env.AI_SERVICE_API_KEY || "";

export async function callAiMisplaced<T>(path: string, payload: unknown): Promise<T> {
  const res = await fetch(`${AI_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(AI_KEY ? { "x-ai-key": AI_KEY } : {}),
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`AI service ${path} failed (${res.status}): ${text}`);
  }
  return (await res.json()) as T;
}

/**
 * Seeds a self-contained 10x10 Demo Warehouse (100 lockers with Luhn check-digit
 * barcodes, ~300 SKUs, 5 workers, 30 days of transaction logs, confusion edges,
 * and 2 ready-to-demo Missing Item Cases) for the given organization.
 */
export async function seedMisplacedDemo(orgId: string) {
  const existingWh = await prisma.warehouse.findFirst({
    where: { orgId, code: "DEMO-10X10" },
    select: { id: true },
  });
  if (existingWh) {
    return { warehouseId: existingWh.id, alreadySeeded: true };
  }

  // 1. Create Demo Warehouse + 4 Zones (A, B, C, D quadrants)
  const warehouse = await prisma.warehouse.create({
    data: {
      orgId,
      code: "DEMO-10X10",
      name: "Demo Fulfillment Grid (10x10)",
      address: "100 AI Detective Way",
    },
  });

  const zoneNames = ["A", "B", "C", "D"] as const;
  const zones = await Promise.all(
    zoneNames.map((z) =>
      prisma.warehouseZone.create({
        data: {
          warehouseId: warehouse.id,
          code: `ZONE-${z}`,
          name: `Zone ${z}`,
          handlingType: z === "D" ? "COLD" : "STANDARD",
        },
      })
    )
  );
  const zoneByCode = Object.fromEntries(zones.map((z, i) => [zoneNames[i], z.id]));

  // 2. Create 300 SKUs (with confusable supplement/electronics/apparel families)
  const brands = ["ApexFit", "NovaLabs", "CoreFuel", "TitanGear", "PulseTech"];
  const families = [
    ["Whey Protein Box", "Creatine Monohydrate", "Mass Gainer Tub"],
    ["USB-C Hub Pro", "USB-C Dock Mini", "HDMI Adapter 4K"],
    ["Nitrile Gloves M", "Nitrile Gloves L", "Latex Gloves M"],
    ["Thermal Label Roll", "Barcode Ribbon 110", "Shipping Pouch A4"],
  ];

  const productData = Array.from({ length: 300 }, (_, i) => {
    const fam = families[i % families.length]!;
    const variant = fam[Math.floor(i / families.length) % fam.length]!;
    const brand = brands[i % brands.length]!;
    return {
      orgId,
      sku: `DM-${String(i + 1).padStart(4, "0")}`,
      barcode: `8901000${String(i + 1).padStart(5, "0")}`,
      name: `${brand} ${variant} #${i + 1}`,
      brand,
      size: i % 2 === 0 ? "1kg" : "500g",
      unitOfMeasure: "BOX",
      minStockLevel: 5,
      reorderQuantity: 25,
    };
  });

  await prisma.product.createMany({ data: productData, skipDuplicates: true });
  const products = await prisma.product.findMany({
    where: { orgId, sku: { startsWith: "DM-" } },
    orderBy: { sku: "asc" },
    take: 300,
  });

  // 3. Create 100 Lockers (10x10 grid) with Mod-10 check-digit barcodes
  const now = new Date();
  const locations = [];
  for (let idx = 0; idx < 100; idx++) {
    const row = Math.floor(idx / 10);
    const col = idx % 10;
    const zCode = row < 5 && col < 5 ? "A" : row < 5 ? "B" : col < 5 ? "C" : "D";
    const assigned = products[idx];
    const daysAgo = (idx * 3) % 21;
    locations.push({
      warehouseId: warehouse.id,
      zoneId: zoneByCode[zCode],
      code: formatLockerCode(idx),
      barcode: formatLockerBarcode(idx),
      rack: `R${row + 1}`,
      shelf: `S${col + 1}`,
      bin: formatLockerCode(idx),
      row,
      col,
      assignedProductId: assigned?.id ?? null,
      capacity: 100,
      unverifiedCount: idx === 42 ? 2 : idx % 7 === 0 ? 1 : 0,
      lastAuditedAt: new Date(now.getTime() - daysAgo * 86400_000),
    });
  }
  await prisma.storageLocation.createMany({ data: locations });
  const createdLocs = await prisma.storageLocation.findMany({
    where: { warehouseId: warehouse.id },
    orderBy: { code: "asc" },
  });

  // 4. Populate Inventory across the 100 lockers
  const invRows = createdLocs.map((loc, idx) => ({
    productId: products[idx]!.id,
    locationId: loc.id,
    quantity: 12 + (idx % 15),
    reservedQuantity: 0,
    lastVerifiedAt: loc.lastAuditedAt,
  }));
  // Add secondary confusable SKU in Locker 42 and Locker 15 for rich demo signals
  if (createdLocs[42] && products[100]) {
    invRows.push({
      productId: products[100].id,
      locationId: createdLocs[42].id,
      quantity: 6,
      reservedQuantity: 0,
      lastVerifiedAt: new Date(now.getTime() - 12 * 86400_000),
    });
  }
  await prisma.inventory.createMany({ data: invRows, skipDuplicates: true });

  // 5. Create 5 Demo Workers (as Users if not present) & 30 days of transaction logs
  const workerIds: string[] = [];
  for (let w = 1; w <= 5; w++) {
    const email = `worker.w${w}.${orgId.slice(0, 6)}@demo.inventrix.local`;
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        orgId,
        email,
        name: `Worker W${w}`,
        passwordHash: "DEMO_LOCKED",
        role: "WAREHOUSE_OPERATOR",
      },
      select: { id: true },
    });
    workerIds.push(user.id);
  }

  // Generate 30 days of synthetic transactions (~240 events) + a realistic co-occurrence
  // for Locker 14 -> Locker 42 within 3 minutes!
  const txRows = [];
  for (let d = 0; d < 30; d++) {
    for (let k = 0; k < 8; k++) {
      const idx = (d * 11 + k * 7) % 100;
      const prod = products[idx]!;
      const loc = createdLocs[idx]!;
      const ts = new Date(now.getTime() - d * 86400_000 - k * 3600_000);
      txRows.push({
        operationId: `demo-${randomUUID()}`,
        productId: prod.id,
        warehouseId: warehouse.id,
        toLocationId: loc.id,
        type: k % 2 === 0 ? ("INWARD" as const) : ("OUTWARD" as const),
        quantity: 2 + (k % 4),
        previousQty: 10,
        newQty: 12 + (k % 4),
        performedById: workerIds[(d + k) % workerIds.length],
        createdAt: ts,
      });
    }
  }

  // Key demo signal: Worker W2 handled SKU #14 at L-014 and opened L-042 3 mins later
  const tBase = new Date(now.getTime() - 2 * 3600_000);
  const loc14 = createdLocs[14];
  const loc42 = createdLocs[42];
  const prod14 = products[14];
  const prod42 = products[42];
  if (loc14 && loc42 && prod14 && prod42) {
    txRows.push(
      {
        operationId: `demo-key-1-${warehouse.id}`,
        productId: prod14.id,
        warehouseId: warehouse.id,
        toLocationId: loc14.id,
        type: "INWARD" as const,
        quantity: 4,
        previousQty: 10,
        newQty: 14,
        performedById: workerIds[1],
        createdAt: tBase,
      },
      {
        operationId: `demo-key-2-${warehouse.id}`,
        productId: prod42.id,
        warehouseId: warehouse.id,
        toLocationId: loc42.id,
        type: "INWARD" as const,
        quantity: 2,
        previousQty: 10,
        newQty: 12,
        performedById: workerIds[1],
        createdAt: new Date(tBase.getTime() + 3 * 60_000),
      }
    );
  }
  await prisma.inventoryTransaction.createMany({ data: txRows, skipDuplicates: true });

  // 6. Seed Confusion Edges between similar-brand / similar-family SKUs
  const edgeRows = [];
  for (let i = 0; i < 40; i++) {
    const a = products[i];
    const b = products[(i + 12) % 100];
    if (a && b && a.id !== b.id) {
      edgeRows.push({
        orgId,
        productAId: a.id,
        productBId: b.id,
        weight: i === 14 ? 2.8 : 1.0 + (i % 3) * 0.4,
      });
    }
  }
  await prisma.confusionEdge.createMany({ data: edgeRows, skipDuplicates: true });

  // 7. Create 1 open MissingCase on Locker 14 so the heatmap works immediately
  if (createdLocs[14] && products[14]) {
    await prisma.missingCase.create({
      data: {
        orgId,
        warehouseId: warehouse.id,
        productId: products[14].id,
        expectedLocationId: createdLocs[14].id,
        reportedById: workerIds[0],
        status: "OPEN",
        notes: "Picker reported shortfall at L-014 during morning wave.",
      },
    });
  }

  return { warehouseId: warehouse.id, alreadySeeded: false };
}
