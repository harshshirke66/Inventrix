import { randomInt } from "node:crypto";

export function generateSku(): string {
  return "SKU-" + String(randomInt(0, 1e6)).padStart(6, "0");
}
