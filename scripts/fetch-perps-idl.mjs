// Reads Jupiter Perpetuals' Anchor IDL from its on-chain IDL account (authoritative, no third-party copy).
// Usage: node scripts/fetch-perps-idl.mjs [rpcUrl]
import { Connection, PublicKey } from "@solana/web3.js";
import { inflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

const program = new PublicKey("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
const rpc = process.argv[2] || process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com";
const connection = new Connection(rpc, "confirmed");

const [base] = PublicKey.findProgramAddressSync([], program);
const idlAddress = await PublicKey.createWithSeed(base, "anchor:idl", program);
const info = await connection.getAccountInfo(idlAddress);
if (!info) throw new Error("No IDL account at " + idlAddress.toBase58());
const len = info.data.readUInt32LE(8 + 32);
const json = inflateSync(info.data.subarray(8 + 32 + 4, 8 + 32 + 4 + len)).toString("utf8");
const idl = JSON.parse(json);
const out = "integrations/vendor/jupiter-perps/idl.json";
writeFileSync(out, JSON.stringify(idl, null, 2));
console.log("IDL account", idlAddress.toBase58(), "→", out, "| name:", idl.name ?? idl.metadata?.name, "| version:", idl.version ?? idl.metadata?.version, "| instructions:", idl.instructions.length);
