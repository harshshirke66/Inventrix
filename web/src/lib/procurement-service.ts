export function computeReplenishmentQty(
  availableStock: number,
  minStockLevel: number,
  reorderQuantity: number,
  pendingPoQty = 0
): number {
  const effectiveStock = availableStock + pendingPoQty;
  if (effectiveStock > minStockLevel) {
    return 0;
  }
  const deficit = Math.max(0, minStockLevel - effectiveStock);
  return Math.max(reorderQuantity, deficit);
}

export interface QuotationCandidate {
  id: string;
  supplierId: string;
  supplierName: string;
  reliabilityScore: number;
  availableQty: number;
  unitPrice: number;
  currency: string;
  moq: number;
  deliveryDays: number;
  additionalCharges: number;
}

export interface RankedQuotation extends QuotationCandidate {
  landedUnitCost: number;
  score: number;
  isRecommended: boolean;
  recommendationReason: string;
}

export function rankSupplierQuotations(
  quotations: QuotationCandidate[],
  neededQty: number
): RankedQuotation[] {
  if (!quotations.length) return [];

  const qty = Math.max(1, neededQty);
  const landedCosts = quotations.map((q) => q.unitPrice + q.additionalCharges / qty);
  const minCost = Math.min(...landedCosts);
  const maxCost = Math.max(...landedCosts);
  const minDays = Math.min(...quotations.map((q) => q.deliveryDays));
  const maxDays = Math.max(...quotations.map((q) => q.deliveryDays));

  const scored = quotations.map((q, idx) => {
    const landedUnitCost = landedCosts[idx] ?? q.unitPrice;
    const costScore =
      maxCost === minCost ? 1 : 1 - (landedUnitCost - minCost) / (maxCost - minCost);
    const speedScore =
      maxDays === minDays ? 1 : 1 - (q.deliveryDays - minDays) / (maxDays - minDays);
    const availScore = Math.min(1, q.availableQty / qty);
    const relScore = Math.min(1, Math.max(0, q.reliabilityScore / 5));

    const totalScore = Math.round(
      (costScore * 0.45 + speedScore * 0.25 + availScore * 0.15 + relScore * 0.15) * 100
    );

    const reasons: string[] = [
      `Landed cost $${landedUnitCost.toFixed(2)}/${q.currency}`,
      `${q.deliveryDays}d delivery`,
      `${q.availableQty} avail (MOQ ${q.moq})`,
      `Reliability ${q.reliabilityScore.toFixed(1)}/5`,
    ];

    return {
      ...q,
      landedUnitCost: Number(landedUnitCost.toFixed(2)),
      score: totalScore,
      isRecommended: false,
      recommendationReason: reasons.join(" • "),
    };
  });

  scored.sort((a, b) => b.score - a.score);
  if (scored[0]) {
    scored[0].isRecommended = true;
    scored[0].recommendationReason = `Top weighted score (${scored[0].score}/100): ${scored[0].recommendationReason}`;
  }
  return scored;
}
