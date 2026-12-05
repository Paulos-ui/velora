// Verifies the PositionRequest PDA formula against live Jupiter Perps request accounts on mainnet.
// Seeds under test: ["position_request", position, counter (u64 LE), [requestChange]].
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import bs58 from "bs58";
const program = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
const c = new Connection(process.argv[2] || "https://api.mainnet-beta.solana.com", "confirmed");
const disc = createHash("sha256").update("account:PositionRequest").digest().subarray(0, 8);
const accs = await c.getProgramAccounts(program, { filters: [{ memcmp: { offset: 0, bytes: bs58.encode(disc) } }] });
console.log("requests found:", accs.length);
let ok = 0, bad = 0;
for (const { pubkey, account } of accs.slice(0, 40)) {
  const d = account.data;
  let o = 8 + 32 * 3;
  const position = new PublicKey(d.subarray(o, o + 32)); o += 32 + 32; // position, mint
  o += 8 + 8 + 8 + 8; // openTime, updateTime, sizeUsdDelta, collateralDelta
  const requestChange = d[o]; o += 1;
  o += 1 + 1; // requestType, side
  for (const size of [8, 8, 8, 8, 1, 1]) o += d[o] ? 1 + size : 1; // option fields
  o += 1; // executed
  const counter = d.subarray(o, o + 8);
  const [pda] = PublicKey.findProgramAddressSync([Buffer.from("position_request"), position.toBuffer(), counter, Buffer.from([requestChange])], program);
  pda.equals(pubkey) ? ok++ : bad++;
}
console.log("seed check — match:", ok, "mismatch:", bad);
