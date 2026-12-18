// Makes a TESTNET-only wallet for writing proofs, saves its key in web/.env and prints just
// the address. Never send real money to it.
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { Wallet } from "ethers";

const file = new URL("../.env", import.meta.url);
const env = existsSync(file) ? readFileSync(file, "utf8") : "";
let key = /^CHAIN_PRIVATE_KEY="?(0x[0-9a-fA-F]{64})"?/m.exec(env)?.[1];
if (!key) {
  key = Wallet.createRandom().privateKey;
  appendFileSync(file, `\nCHAIN_PRIVATE_KEY="${key}"\n`);
  console.log("A new testnet wallet was saved to web/.env");
}
console.log("Address (get free test POL for this):", new Wallet(key).address);
