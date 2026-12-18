import { jwtVerify, SignJWT } from "jose";
import { getJwtSecret } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendDocumentsMail } from "@/lib/mailer";
import { describeQuantity } from "@/lib/packing";

/** The papers of one order. Each is drawn from the order itself, so none can disagree with it. */
export const DOCUMENTS = {
  po: { title: "Purchase Order", prefix: "PO" },
  challan: { title: "Delivery Challan", prefix: "DC" },
  invoice: { title: "Invoice", prefix: "INV" },
  grn: { title: "Goods Receipt Note", prefix: "GRN" },
} as const;
export type DocumentKind = keyof typeof DOCUMENTS;

export const isDocumentKind = (value: string): value is DocumentKind =>
  Object.hasOwn(DOCUMENTS, value);

/** Which papers exist for an order as it stands now. */
export function documentsFor(order: {
  status: string;
  items: Array<{ dispatchedQty: number }>;
}): DocumentKind[] {
  const dispatched = order.items.some((i) => i.dispatchedQty > 0);
  const received = order.status === "RECEIVED";
  return [
    "po",
    ...(dispatched || received ? (["challan", "invoice"] as const) : []),
    ...(received ? (["grn"] as const) : []),
  ];
}

export const documentNumber = (kind: DocumentKind, poNumber: string) =>
  `${DOCUMENTS[kind].prefix}-${poNumber.replace(/^PO-/, "")}`;

// A different key from the sign-in one, so a document link can never be used to sign in.
const linkKey = () => new Uint8Array([...new TextEncoder().encode("documents:"), ...getJwtSecret()]);

/** A link that opens one order's papers without signing in, for emails and the phone app. */
export async function documentLinks(order: {
  id: string;
  status: string;
  items: Array<{ dispatchedQty: number }>;
}) {
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(order.id)
    .setExpirationTime("90d")
    .sign(linkKey());
  return documentsFor(order).map((kind) => ({
    kind,
    title: DOCUMENTS[kind].title,
    path: `/api/documents/${order.id}/${kind}?t=${token}`,
  }));
}

export async function mayOpen(token: string, orderId: string) {
  try {
    const { payload } = await jwtVerify(token, linkKey());
    return payload.sub === orderId;
  } catch {
    return false;
  }
}

export interface DocumentOrder {
  poNumber: string;
  status: string;
  createdAt: Date;
  updatedAt: Date;
  deadlineAt: Date | null;
  vendorUpdatedAt: Date | null;
  notes: string | null;
  vendorNote: string | null;
  supplier: {
    name: string;
    contactName: string | null;
    email: string | null;
    phone: string | null;
    address: string | null;
  };
  buyer: { name: string; email: string } | null;
  items: Array<{
    quantity: number;
    dispatchedQty: number;
    unitPrice: number;
    boxSize: number | null;
    packType: string | null;
    packInner: number | null;
    product: { sku: string; name: string; unitOfMeasure: string };
  }>;
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const money = (value: number) =>
  `₹${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const day = (value: Date) =>
  value.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });

/** A page that prints, or saves as PDF, on one A4 sheet. */
export function renderDocument(kind: DocumentKind, order: DocumentOrder) {
  const ordered = kind === "po";
  const priced = kind === "po" || kind === "invoice";
  const lines = order.items
    .map((item) => ({
      item,
      // What this paper is about: what was ordered, or what has left.
      count: ordered || kind === "grn" ? item.quantity : item.dispatchedQty,
    }))
    .filter((line) => line.count > 0);
  const total = lines.reduce((sum, l) => sum + l.count * l.item.unitPrice, 0);
  const dated = ordered
    ? order.createdAt
    : kind === "grn"
      ? order.updatedAt
      : (order.vendorUpdatedAt ?? order.updatedAt);
  const number = documentNumber(kind, order.poNumber);

  const party = (label: string, rows: Array<string | null | undefined>) =>
    `<div class="party"><h3>${label}</h3>${rows
      .filter(Boolean)
      .map((row, i) => `<p${i ? "" : ' class="name"'}>${escapeHtml(row!)}</p>`)
      .join("")}</div>`;
  const vendor = [
    order.supplier.name,
    order.supplier.contactName,
    order.supplier.address,
    order.supplier.email,
    order.supplier.phone,
  ];
  const buyer = [order.buyer?.name ?? "INVENTRIX warehouse", order.buyer?.email];
  // The invoice and the challan are the vendor's papers to the buyer.
  const fromVendor = kind === "invoice" || kind === "challan";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(number)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.5 Segoe UI,Helvetica,Arial,sans-serif;color:#111a2e;background:#f5f6f9;padding:24px 12px}
.sheet{max-width:780px;margin:0 auto;background:#fff;border:1px solid #e4e8ef;border-radius:12px;padding:32px}
header{display:flex;justify-content:space-between;gap:16px;flex-wrap:wrap;border-bottom:4px solid #da1b2c;padding-bottom:16px}
header img{width:190px;height:auto}
h1{font-size:22px;text-align:right}
.meta{text-align:right;color:#667085}
.parties{display:flex;gap:24px;flex-wrap:wrap;margin:24px 0}
.party{flex:1;min-width:200px}
h3{font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#98a2b3;margin-bottom:4px}
.name{font-weight:700}
table{width:100%;border-collapse:collapse}
th{background:#111a2e;color:#fff;text-align:left;font-size:12px;padding:8px 10px}
td{border-bottom:1px solid #e4e8ef;padding:10px;vertical-align:top}
small{color:#667085;display:block}
.num{text-align:right;white-space:nowrap}
.total td{font-weight:700;font-size:16px;border-bottom:0}
.note{margin-top:16px;color:#475467}
.sign{display:flex;justify-content:space-between;gap:24px;margin-top:64px;color:#667085;font-size:12px}
.sign div{border-top:1px solid #98a2b3;padding-top:6px;min-width:180px}
button{display:block;margin:0 auto 16px;background:#da1b2c;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer}
@media print{body{background:#fff;padding:0}.sheet{border:0;border-radius:0;padding:0}button{display:none}th{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style>
</head>
<body>
<button onclick="window.print()">Print / Save as PDF</button>
<main class="sheet">
<header>
  <img src="/logo.png" alt="INVENTRIX">
  <div>
    <h1>${DOCUMENTS[kind].title}</h1>
    <p class="meta"><b>${escapeHtml(number)}</b><br>Date: ${day(dated)}<br>Order: ${escapeHtml(order.poNumber)}${
      ordered && order.deadlineAt ? `<br>Deliver by: ${day(order.deadlineAt)}` : ""
    }</p>
  </div>
</header>
<section class="parties">
  ${party("From", fromVendor ? vendor : buyer)}
  ${party("To", fromVendor ? buyer : vendor)}
</section>
<table>
  <tr><th>#</th><th>Item</th><th class="num">Quantity</th>${priced ? '<th class="num">Rate</th><th class="num">Amount</th>' : ""}</tr>
  ${lines
    .map(({ item, count }, i) => {
      // Packs are described only when the count is the whole line.
      const amount =
        count === item.quantity
          ? describeQuantity({ ...item, unit: item.product.unitOfMeasure })
          : `${count} ${item.product.unitOfMeasure}`;
      return `<tr><td>${i + 1}</td><td>${escapeHtml(item.product.name)}<small>${escapeHtml(item.product.sku)}</small></td><td class="num">${escapeHtml(amount)}</td>${
        priced
          ? `<td class="num">${money(item.unitPrice)}</td><td class="num">${money(count * item.unitPrice)}</td>`
          : ""
      }</tr>`;
    })
    .join("")}
  ${priced ? `<tr class="total"><td colspan="4" class="num">Total</td><td class="num">${money(total)}</td></tr>` : ""}
</table>
${priced ? '<p class="note">Amounts do not include taxes.</p>' : ""}
${ordered && order.notes ? `<p class="note"><b>Instructions:</b> ${escapeHtml(order.notes)}</p>` : ""}
${kind === "challan" && order.vendorNote ? `<p class="note"><b>Vendor note:</b> ${escapeHtml(order.vendorNote)}</p>` : ""}
<div class="sign">
  <div>${fromVendor ? "For " + escapeHtml(order.supplier.name) : "Authorised by"}</div>
  <div>${kind === "po" ? "Accepted by vendor" : "Received by"}</div>
</div>
</main>
</body>
</html>`;
}

/** Links in emails must open from anywhere, so a local run points at the live site. */
export const publicOrigin = (requestUrl: string) =>
  /localhost|127\.0\.0\.1/.test(requestUrl)
    ? "https://inventrix-nu.vercel.app"
    : new URL(requestUrl).origin;

/** Emails the vendor the challan and invoice for what an order now shows as dispatched. */
export async function mailDispatchDocuments(orderId: string, requestUrl: string) {
  const order = await prisma.purchaseOrder.findUnique({
    where: { id: orderId },
    include: { supplier: true, items: { select: { dispatchedQty: true } } },
  });
  if (!order?.supplier.email) return false;
  const origin = publicOrigin(requestUrl);
  return sendDocumentsMail({
    to: order.supplier.email,
    name: order.supplier.contactName || order.supplier.name,
    poNumber: order.poNumber,
    documents: (await documentLinks(order)).map((d) => ({ title: d.title, url: origin + d.path })),
  });
}
