// Mainnet smoke test for the Jupiter Perps request builder. Simulation only: nothing is signed or sent.
// Usage: node --import tsx --conditions=react-server scripts/smoke-perps.mts
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import bs58 from "bs58";
const mod = await import("../integrations/jupiter-perps.ts");
const { buildOpenRequest, perpPrices, perpsProgram, readPositions } = (mod.default ?? mod) as typeof import("../integrations/jupiter-perps.ts");

const rpc = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const c = new Connection(rpc, "confirmed");
const [perpetuals] = PublicKey.findProgramAddressSync([Buffer.from("perpetuals")], perpsProgram);
console.log("perpetuals PDA", perpetuals.toBase58(), "exists:", Boolean(await c.getAccountInfo(perpetuals)));
console.log("prices", (await perpPrices()).prices);

// Find a real position owner, decode their positions, then simulate an open as them.
const disc = createHash("sha256").update("account:Position").digest().subarray(0, 8);
const accs = await c.getProgramAccounts(perpsProgram, {
  filters: [{ memcmp: { offset: 0, bytes: bs58.encode(disc) } }, { memcmp: { offset: 8 + 32 * 3, bytes: "G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa" } }],
  dataSlice: { offset: 0, length: 177 },
});
console.log("short positions scanned", accs.length);
const open = accs.filter((a) => a.account.data.readBigUInt64LE(161) > 0n).slice(0, 40);
let tried = 0;
for (const a of open) {
  const owner = new PublicKey(a.account.data.subarray(8, 40)).toBase58();
  const positions = await readPositions(owner).catch((e) => (console.log("read failed", e.message), []));
  await new Promise((r) => setTimeout(r, 800));
  if (!positions.length) continue;
  console.log("owner", owner.slice(0, 6), "positions", positions.map((p) => `${p.asset} ${p.side} ${p.leverage.toFixed(1)}x entry ${p.entryPrice.toFixed(2)} pnl ${p.pnlUsd.toFixed(2)}`));
  try {
    const built = await buildOpenRequest({ owner, asset: "SOL", side: "short", collateralUsd: 10, leverage: 2, slippageBps: 100 });
    console.log("SIMULATION OK short", built.unitsConsumed, "CU");
    const long = await buildOpenRequest({ owner, asset: "SOL", side: "long", collateralUsd: 10, leverage: 2, slippageBps: 100 });
    console.log("SIMULATION OK long", long.unitsConsumed, "CU");
    break;
  } catch (e) {
    console.log("sim rejected:", (e as Error).message);
  }
  if (++tried >= 6) break;
}
