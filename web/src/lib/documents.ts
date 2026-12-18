import { jwtVerify, SignJWT } from "jose";
import { getJwtSecret } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { sendDocumentsMail } from "@/lib/mailer";
import { describeQuantity, packName } from "@/lib/packing";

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
  const link = (kind: string, title: string) => ({
    kind,
    title,
    path: `/api/documents/${order.id}/${kind}?t=${token}`,
  });
  return [
    ...documentsFor(order).map((kind) => link(kind, DOCUMENTS[kind].title)),
    link("verify", "Verify record"),
  ];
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

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
  "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function words(n: number): string {
  if (n < 20) return ONES[n]!;
  if (n < 100) return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(" ");
  // Indian grouping: hundred, thousand, lakh, crore.
  for (const [size, name] of [
    [10_000_000, "Crore"],
    [100_000, "Lakh"],
    [1_000, "Thousand"],
    [100, "Hundred"],
  ] as const) {
    if (n >= size) {
      const rest = n % size;
      return `${words(Math.floor(n / size))} ${name}${rest ? ` ${words(rest)}` : ""}`;
    }
  }
  return "";
}

export function amountInWords(value: number) {
  const [rupees, paise] = value.toFixed(2).split(".").map(Number);
  return `Rupees ${words(rupees!) || "Zero"}${paise ? ` and ${words(paise)} Paise` : ""} only`;
}

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:14px/1.5 Segoe UI,Helvetica,Arial,sans-serif;color:#111a2e;background:#f5f6f9;padding:24px 12px}
.sheet{max-width:780px;margin:0 auto;background:#fff;border:1px solid #e4e8ef;padding:32px}
img{width:180px;height:auto}
.row{display:flex;justify-content:space-between;gap:24px;flex-wrap:wrap}
.col{flex:1;min-width:200px}
.right{text-align:right}
h3{font-size:11px;letter-spacing:1px;text-transform:uppercase;color:#98a2b3;margin-bottom:4px}
.name{font-weight:700}
.muted{color:#667085}
table{width:100%;border-collapse:collapse;margin-top:20px}
th{text-align:left;font-size:12px;padding:9px 10px}
td{padding:11px 10px;vertical-align:top;border-bottom:1px solid #e4e8ef}
small{color:#667085;display:block}
.num{text-align:right;white-space:nowrap}
.sign{display:flex;justify-content:space-between;gap:24px;margin-top:64px;color:#667085;font-size:12px}
.sign div{border-top:1px solid #98a2b3;padding-top:6px;flex:1;max-width:200px}
button{display:block;margin:0 auto 16px;background:#111a2e;color:#fff;border:0;border-radius:8px;padding:10px 20px;font-size:14px;font-weight:600;cursor:pointer}
@media print{body{background:#fff;padding:0}.sheet{border:0;padding:0}button{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
`;

/** Each paper looks different, so nobody picks up the wrong one. */
const KIND_CSS: Record<DocumentKind, string> = {
  po: `.band{background:#111a2e;color:#fff;margin:-32px -32px 24px;padding:24px 32px}
.band .logo{background:#fff;border-radius:8px;padding:8px 12px;align-self:center}
.band .muted{color:#cbd2e1}
.due{margin:20px 0 0;border:2px solid #111a2e;border-radius:10px;padding:12px 16px;font-size:16px}
th{background:#eef1f7;border-bottom:2px solid #111a2e}
.total td{font-weight:700;font-size:16px;border-top:2px solid #111a2e;border-bottom:0}`,
  challan: `.sheet{border:2px dashed #b54708}
h1{color:#b54708;font-size:24px;letter-spacing:2px;text-transform:uppercase;text-align:center;margin:20px 0 4px}
.stamp{display:block;width:max-content;margin:0 auto 20px;border:2px solid #b54708;color:#b54708;font-weight:700;font-size:11px;letter-spacing:2px;padding:3px 10px;transform:rotate(-2deg)}
.boxed>.col{border:1px solid #111a2e;padding:12px}
.boxed{gap:12px}
.fill{display:flex;gap:8px;margin-top:10px}.fill span{flex:1;border-bottom:1px dotted #667085}
th,td{border:1px solid #111a2e}
th{background:#fdf0e3}
.check{width:110px}`,
  invoice: `.sheet{border-top:10px solid #da1b2c}
h1{color:#da1b2c;font-size:36px;letter-spacing:3px;text-transform:uppercase}
.payable{background:#da1b2c;color:#fff;border-radius:12px;padding:14px 22px;text-align:right;align-self:flex-start}
.payable b{display:block;font-size:28px}
.from{margin:24px 0;padding:16px;background:#fdf3f4;border-radius:12px}
th{color:#da1b2c;border-bottom:2px solid #da1b2c;text-transform:uppercase}
.totals{width:300px;margin-left:auto;margin-top:16px}
.totals p{display:flex;justify-content:space-between;padding:6px 0}
.totals .grand{border-top:2px solid #da1b2c;font-size:18px;font-weight:700}
.words{margin-top:16px;border-left:4px solid #da1b2c;padding-left:12px;font-style:italic}`,
  grn: `.sheet{border-left:12px solid #067647}
h1{color:#067647;font-size:24px}
.ok{margin:20px 0 0;background:#e7f6ee;color:#067647;border-radius:10px;padding:12px 16px;font-weight:700}
th{background:#067647;color:#fff}
.remarks{margin-top:24px}.remarks span{display:block;border-bottom:1px dotted #667085;height:28px}`,
};

/** A page that prints, or saves as PDF, on one A4 sheet. */
export function renderDocument(kind: DocumentKind, order: DocumentOrder, verifyCode = "") {
  const lines = order.items
    .map((item) => ({
      item,
      // What this paper is about: what was ordered, or what has left.
      count: kind === "po" || kind === "grn" ? item.quantity : item.dispatchedQty,
    }))
    .filter((line) => line.count > 0);
  const total = lines.reduce((sum, l) => sum + l.count * l.item.unitPrice, 0);
  const dated = day(
    kind === "po"
      ? order.createdAt
      : kind === "grn"
        ? order.updatedAt
        : (order.vendorUpdatedAt ?? order.updatedAt)
  );
  const number = escapeHtml(documentNumber(kind, order.poNumber));
  const po = escapeHtml(order.poNumber);
  const title = DOCUMENTS[kind].title;
  const logo = '<img src="/logo.png" alt="INVENTRIX">';

  const party = (label: string, rows: Array<string | null | undefined>) =>
    `<div class="col"><h3>${label}</h3>${rows
      .filter(Boolean)
      .map((row, i) => `<p${i ? ' class="muted"' : ' class="name"'}>${escapeHtml(row!)}</p>`)
      .join("")}</div>`;
  const vendor = [
    order.supplier.name,
    order.supplier.contactName,
    order.supplier.address,
    order.supplier.email,
    order.supplier.phone,
  ];
  const buyer = [order.buyer?.name ?? "INVENTRIX warehouse", order.buyer?.email];

  type Line = (typeof lines)[number];
  const product = ({ item }: Line) =>
    `${escapeHtml(item.product.name)}<small>${escapeHtml(item.product.sku)}</small>`;
  // Packs are described only when the count is the whole line.
  const quantity = ({ item, count }: Line) =>
    escapeHtml(
      count === item.quantity
        ? describeQuantity({ ...item, unit: item.product.unitOfMeasure })
        : `${count} ${item.product.unitOfMeasure}`
    );
  const table = (head: string[], cells: (line: Line, index: number) => string[], foot = "") =>
    `<table><tr>${head.map((h) => `<th>${h}</th>`).join("")}</tr>${lines
      .map((line, i) => `<tr>${cells(line, i).map((c) => `<td>${c}</td>`).join("")}</tr>`)
      .join("")}${foot}</table>`;
  const priced = () =>
    [
      ["#", "Item", "Quantity", "Rate", "Amount"],
      (line: Line, i: number) => [
        String(i + 1),
        product(line),
        quantity(line),
        money(line.item.unitPrice),
        money(line.count * line.item.unitPrice),
      ],
    ] as [string[], (line: Line, i: number) => string[]];
  const signatures = (...names: string[]) =>
    `<div class="sign">${names.map((n) => `<div>${n}</div>`).join("")}</div>`;

  const bodies: Record<DocumentKind, () => string> = {
    po: () => `
<div class="band row"><div class="logo">${logo}</div><div class="right"><h1>${title}</h1><p><b>${number}</b></p><p class="muted">${dated}</p></div></div>
<div class="row">${party("Ordered by", buyer)}${party("Supplier", vendor)}</div>
<p class="due">Please supply the goods below${order.deadlineAt ? ` by <b>${day(order.deadlineAt)}</b>` : ""}.</p>
${table(...priced(), `<tr class="total"><td colspan="4" class="num">Order value</td><td>${money(total)}</td></tr>`)}
${order.notes ? `<p style="margin-top:16px"><b>Instructions:</b> ${escapeHtml(order.notes)}</p>` : ""}
<p class="muted" style="margin-top:16px">Quote ${po} on your challan and invoice. Amounts do not include taxes.</p>
${signatures("Authorised by buyer", "Accepted by supplier")}`,

    challan: () => {
      const packs = ({ item, count }: Line) =>
        item.boxSize && count % item.boxSize === 0
          ? `${count / item.boxSize} ${packName(item.packType, count / item.boxSize)}`
          : "Loose";
      const fill = (label: string) => `<p class="fill">${label}<span></span></p>`;
      return `
<div class="row">${logo}<div class="right"><p>Challan no. <b>${number}</b></p><p>Date: ${dated}</p><p>Against order: ${po}</p></div></div>
<h1>${title}</h1><span class="stamp">GOODS IN TRANSIT - NOT A BILL</span>
<div class="row boxed">${party("Consignor (sent by)", vendor)}${party("Consignee (deliver to)", buyer)}
<div class="col"><h3>Transport</h3>${fill("Vehicle no.")}${fill("Driver")}${fill("Phone")}</div></div>
${table(["#", "Goods", "Packages", "Quantity sent", '<span class="check">Checked at gate</span>'], (line, i) => [String(i + 1), product(line), packs(line), quantity(line), ""])}
${order.vendorNote ? `<p style="margin-top:16px"><b>Vendor note:</b> ${escapeHtml(order.vendorNote)}</p>` : ""}
${signatures("Dispatched by", "Driver", "Received by (sign and stamp)")}`;
    },

    invoice: () => `
<div class="row"><div>${logo}<h1>${title}</h1><p class="muted">No. <b>${number}</b> · ${dated} · Order ${po}</p></div>
<div class="payable">Amount payable<b>${money(total)}</b></div></div>
<div class="row from">${party("Billed by", vendor)}${party("Billed to", buyer)}</div>
${table(...priced())}
<div class="totals"><p><span>Subtotal</span><span>${money(total)}</span></p><p><span>Tax</span><span>Not included</span></p><p class="grand"><span>Total</span><span>${money(total)}</span></p></div>
<p class="words">${amountInWords(total)}</p>
<p class="muted" style="margin-top:12px">Billed for goods dispatched up to ${dated}.</p>
${signatures(`For ${escapeHtml(order.supplier.name)}`)}`,

    grn: () => `
<div class="row">${logo}<div class="right"><h1>${title}</h1><p><b>${number}</b></p><p class="muted">${dated} · Order ${po}</p></div></div>
<p class="ok">Goods received into the warehouse.</p>
<div class="row" style="margin-top:20px">${party("Received from", vendor)}${party("Received at", buyer)}</div>
${table(["#", "Item", "Ordered", "Dispatched by vendor", "Received"], (line, i) => [String(i + 1), product(line), quantity(line), String(line.item.dispatchedQty), `<b>${line.count}</b>`])}
<div class="remarks"><h3>Condition and remarks</h3><span></span><span></span></div>
${signatures("Checked by", "Warehouse manager")}`,
  };

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${number}</title>
<style>${BASE_CSS}${KIND_CSS[kind]}</style>
</head>
<body>
<button onclick="window.print()">Print / Save as PDF</button>
<main class="sheet">${bodies[kind]()}
${verifyCode ? `<div style="margin-top:28px;display:flex;align-items:center;gap:12px;font-size:12px;color:#667085"><div style="width:96px">${verifyCode}</div><span>Scan to check that this order has not been changed since it was recorded.</span></div>` : ""}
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
