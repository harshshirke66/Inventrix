import { randomInt } from "node:crypto";

/** Check digit of the first 12 digits of an EAN-13 barcode. */
export function ean13CheckDigit(digits: string): number {
  const sum = [...digits].reduce((total, d, i) => total + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}

/** An EAN-13 in the "2" range, which is set aside for codes used inside one business. */
export function generateBarcode(): string {
  const body = "2" + String(randomInt(0, 1e11)).padStart(11, "0");
  return body + ean13CheckDigit(body);
}

export function generateSku(): string {
  return "SKU-" + String(randomInt(0, 1e6)).padStart(6, "0");
}
