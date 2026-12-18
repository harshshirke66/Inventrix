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

export interface LockerCodeValidation {
  valid: boolean;
  normalized: string;
  reason?: string;
}

/**
 * Validates a scanned or typed locker barcode (e.g. L-014-7).
 * Accepts plain L-014 when check digit is omitted only if allowLegacy=true.
 */
export function validateLockerBarcode(
  raw: string,
  allowLegacy = false
): LockerCodeValidation {
  const normalized = raw.trim().toUpperCase();
  const match = /^L-(\d{3})-(\d)$/.exec(normalized);
  if (match && match[1] && match[2]) {
    const digits = match[1];
    const checkStr = match[2];
    const expected = computeLuhnCheckDigit(digits);
    if (Number(checkStr) !== expected) {
      return {
        valid: false,
        normalized,
        reason: `Invalid check digit on ${normalized} (expected -${expected}). Possible typo.`,
      };
    }
    return { valid: true, normalized };
  }

  if (allowLegacy && /^L-\d{3}$/.test(normalized)) {
    return { valid: true, normalized };
  }

  return {
    valid: false,
    normalized,
    reason: `Invalid locker barcode format "${raw}". Expected L-XXX-C (e.g., L-014-7).`,
  };
}
