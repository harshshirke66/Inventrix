/**
 * Locker / bin barcode helpers with Mod-10 (Luhn) check digits.
 * Format: L-RRR-C (e.g., L-014-7), where RRR is the 3-digit locker index
 * and C is a check digit that catches single-digit typos and adjacent swaps.
 */

export function computeLuhnCheckDigit(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let val = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 0) {
      val *= 2;
      if (val > 9) val -= 9;
    }
    sum += val;
  }
  return (10 - (sum % 10)) % 10;
}

export function formatLockerBarcode(index: number): string {
  const padded = String(index).padStart(3, "0");
  const check = computeLuhnCheckDigit(padded);
  return `L-${padded}-${check}`;
}

export function formatLockerCode(index: number): string {
  return `L-${String(index).padStart(3, "0")}`;
}
