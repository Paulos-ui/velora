// Verifies Velora's Position PDA derivation against real on-chain Jupiter Perps positions.
import { Connection, PublicKey } from "@solana/web3.js";
import { createHash } from "node:crypto";
import bs58 from "bs58";
const program = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
const c = new Connection(process.argv[2] || "https://api.mainnet-beta.solana.com", "confirmed");
const disc = createHash("sha256").update("account:Position").digest().subarray(0, 8);
const accs = await c.getProgramAccounts(program, {
  filters: [{ memcmp: { offset: 0, bytes: bs58.encode(disc) } }],
  dataSlice: { offset: 0, length: 8 + 32 * 4 + 8 + 8 + 1 },
});
console.log("positions found:", accs.length);
let ok = 0, bad = 0;
for (const { pubkey, account } of accs.slice(0, 25)) {
  const d = account.data;
  const owner = new PublicKey(d.subarray(8, 40)), pool = new PublicKey(d.subarray(40, 72));
  const custody = new PublicKey(d.subarray(72, 104)), collateral = new PublicKey(d.subarray(104, 136));
  const side = d[152];
  const [pda] = PublicKey.findProgramAddressSync(
    [Buffer.from("position"), owner.toBuffer(), pool.toBuffer(), custody.toBuffer(), collateral.toBuffer(), Buffer.from([side])], program);
  pda.equals(pubkey) ? ok++ : bad++;
}
console.log("seed check — match:", ok, "mismatch:", bad);
