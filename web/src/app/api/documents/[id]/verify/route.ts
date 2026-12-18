import { prisma } from "@/lib/db";
import { apiError, handleApiError } from "@/lib/api-response";
import { mayOpen } from "@/lib/documents";
import { explorerUrl, PROOF_KINDS, verifyOrder, type ChainState } from "@/lib/proofs";

const CHAIN: Record<ChainState, [string, string]> = {
  confirmed: ["On blockchain", "good"],
  pending: ["Waiting for confirmation", "wait"],
  mismatch: ["Blockchain disagrees", "bad"],
  unreachable: ["Blockchain not reachable", "wait"],
  none: ["Not on blockchain", "wait"],
};

const ICONS = {
  good: '<path d="M20 6 9 17l-5-5"/>',
  wait: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bad: '<path d="M12 8v5M12 17h.01"/><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  empty: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 14h8M8 17h5"/>',
};
const icon = (name: keyof typeof ICONS, size: number) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const CSS = `
*{box-sizing:border-box;margin:0;padding:0}
body{font:15px/1.5 Segoe UI,Roboto,Helvetica,Arial,sans-serif;background:#f2f4f8;color:#111a2e;padding:16px 14px 40px}
main{max-width:560px;margin:0 auto}
.good{--c:#067647;--soft:#e7f6ee}.wait{--c:#b54708;--soft:#fdf0e3}.bad{--c:#da1b2c;--soft:#fdecee}.empty{--c:#475467;--soft:#eef1f7}
.brand{text-align:center;padding:6px 0 16px}.brand img{width:170px;height:auto}
.card{background:#fff;border:1px solid #e4e8ef;border-radius:18px;box-shadow:0 6px 24px rgba(17,26,46,.06)}
.hero{text-align:center;padding:28px 22px;border-top:6px solid var(--c)}
.badge{width:76px;height:76px;margin:0 auto 14px;border-radius:50%;background:var(--soft);color:var(--c);display:flex;align-items:center;justify-content:center}
h1{font-size:22px;line-height:1.25;color:var(--c)}
.hero p{color:#667085;margin-top:8px}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:1px;background:#e4e8ef;margin-top:14px;overflow:hidden}
.facts div{background:#fff;padding:13px 16px}
.facts span{display:block;font-size:11px;letter-spacing:.8px;text-transform:uppercase;color:#98a2b3}
.facts b{font-size:14px;word-break:break-word}
h2{font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#98a2b3;margin:24px 4px 10px}
ol{list-style:none}
li{display:flex;gap:12px;position:relative;padding-bottom:12px}
li:not(:last-child)::before{content:"";position:absolute;left:17px;top:36px;bottom:0;width:2px;background:#e4e8ef}
.dot{flex:none;width:36px;height:36px;border-radius:50%;background:var(--soft);color:var(--c);display:flex;align-items:center;justify-content:center}
.step{flex:1;min-width:0;padding:14px 16px}
.top{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.pill{font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:var(--soft);color:var(--c);height:max-content}
small{display:block;color:#667085;font-size:12px}
a{display:inline-block;margin-top:10px;font-size:13px;font-weight:700;color:#da1b2c;text-decoration:none}
.how{padding:16px 18px;margin-top:12px;color:#475467;font-size:13px}
`;

/** Opened by scanning the code on a document: has anything been changed since it happened? */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const token = new URL(request.url).searchParams.get("t") ?? "";
    if (!(await mayOpen(token, id))) return apiError("This link is not valid any more", 401);
    const order = await prisma.purchaseOrder.findUnique({
      where: { id },
      select: {
        poNumber: true,
        createdAt: true,
        supplier: { select: { name: true } },
        items: { select: { quantity: true, dispatchedQty: true } },
      },
    });
    if (!order) return apiError("Order not found", 404);
    const records = await verifyOrder(id);

    const tampered = records.some((r) => r.tampered);
    const onChain = records.length > 0 && records.every((r) => r.chain === "confirmed");
    const [state, headline, detail] = tampered
      ? ["bad", "Tampered record", "Something was changed after it had been recorded."]
      : onChain
        ? ["good", "Verified and unchanged", "Every step matches what was written to the blockchain."]
        : records.length
          ? [
              "wait",
              "Unchanged, not yet confirmed",
              "The data matches our record, but the blockchain has not confirmed every step.",
            ]
          : [
              "empty",
              "No record for this order",
              "It was placed before record keeping began. New orders are recorded automatically.",
            ];
    const sum = (key: "quantity" | "dispatchedQty") =>
      order.items.reduce((total, i) => total + i[key], 0);
    const when = (value: Date) =>
      value.toLocaleString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      });
    const poNumber = escapeHtml(order.poNumber);
    const facts = [
      ["Order", poNumber],
      ["Vendor", escapeHtml(order.supplier.name)],
      ["Dispatched", `${sum("dispatchedQty")} of ${sum("quantity")}`],
      ["Ordered on", when(order.createdAt)],
    ];

    const steps = records
      .map((r) => {
        const [label, tone] = r.tampered ? ["Changed", "bad"] : CHAIN[r.chain];
        return `<li class="${tone}"><span class="dot">${icon(tone as keyof typeof ICONS, 18)}</span>
<div class="card step"><div class="top"><b>${PROOF_KINDS[r.kind]}</b><span class="pill">${label}</span></div>
<small>${when(r.createdAt)}</small>
${r.txHash ? `<a href="${encodeURI(explorerUrl(r.txHash))}" target="_blank" rel="noreferrer">View on blockchain &#8594;</a>` : ""}
</div></li>`;
      })
      .join("");

    return new Response(
      `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verify ${poNumber}</title><style>${CSS}</style></head>
<body><main>
<div class="brand"><img src="/logo.png" alt="INVENTRIX"></div>
<section class="card hero ${state}">
<div class="badge">${icon(state as keyof typeof ICONS, 38)}</div>
<h1>${headline}</h1><p>${detail}</p>
</section>
<div class="card facts">${facts.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join("")}</div>
${steps ? `<h2>History</h2><ol>${steps}</ol>` : ""}
<div class="card how">Each step of an order gets a unique fingerprint, linked to the one before it. Only that fingerprint is written to the blockchain, so no one can quietly change the history.</div>
</main></body></html>`,
      {
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "private, no-store",
          "Referrer-Policy": "no-referrer",
          "X-Robots-Tag": "noindex",
        },
      }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
