import { prisma } from "@/lib/db";
import { apiError, handleApiError } from "@/lib/api-response";
import { mayOpen } from "@/lib/documents";
import { explorerUrl, PROOF_KINDS, verifyOrder, type ChainState } from "@/lib/proofs";

const CHAIN: Record<ChainState, string> = {
  confirmed: "Confirmed on the blockchain",
  pending: "Sent to the blockchain, waiting to be confirmed",
  mismatch: "The blockchain holds a different value",
  unreachable: "The blockchain could not be reached just now",
  none: "Recorded here only, not written to the blockchain",
};

/** Opened by scanning the code on a document: has anything been changed since it happened? */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    const token = new URL(request.url).searchParams.get("t") ?? "";
    if (!(await mayOpen(token, id))) return apiError("This link is not valid any more", 401);
    const order = await prisma.purchaseOrder.findUnique({
      where: { id },
      select: { poNumber: true },
    });
    if (!order) return apiError("Order not found", 404);
    const records = await verifyOrder(id);

    const tampered = records.some((r) => r.tampered);
    const onChain = records.length > 0 && records.every((r) => r.chain === "confirmed");
    const [colour, headline] = tampered
      ? ["#da1b2c", "Tampered: the data was changed after it was recorded"]
      : onChain
        ? ["#067647", "Verified on the blockchain"]
        : records.length
          ? ["#b54708", "Unchanged, but not yet confirmed on the blockchain"]
          : ["#667085", "Nothing has been recorded for this order"];

    const rows = records
      .map(
        (r) => `<li style="border-left:4px solid ${r.tampered ? "#da1b2c" : r.chain === "confirmed" ? "#067647" : "#b54708"}">
<b>${PROOF_KINDS[r.kind]}</b> ${r.tampered ? '<em>changed</em>' : ""}
<small>${r.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" })}</small>
<small>${CHAIN[r.chain]}</small>
<code>${r.hash}</code>
${r.txHash ? `<a href="${encodeURI(explorerUrl(r.txHash))}" target="_blank" rel="noreferrer">View transaction</a>` : ""}
</li>`
      )
      .join("");

    return new Response(
      `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Verify ${order.poNumber.replace(/[<>&]/g, "")}</title>
<style>
body{font:14px/1.5 Segoe UI,Helvetica,Arial,sans-serif;background:#f5f6f9;color:#111a2e;margin:0;padding:24px 12px}
main{max-width:640px;margin:0 auto}
header{background:${colour};color:#fff;border-radius:14px;padding:20px 24px}
h1{font-size:19px;margin:0}
ul{list-style:none;padding:0}
li{background:#fff;border-radius:10px;padding:14px 16px;margin-top:10px}
small{display:block;color:#667085}
code{display:block;word-break:break-all;font-size:11px;color:#475467;margin:6px 0}
em{color:#da1b2c;font-weight:700}
</style></head>
<body><main>
<header><h1>${headline}</h1><div>Order ${order.poNumber.replace(/[<>&]/g, "")}</div></header>
<ul>${rows}</ul>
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
