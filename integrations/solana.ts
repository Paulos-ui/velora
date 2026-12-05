import "server-only";
import bs58 from "bs58";
import { z } from "zod";
import { solanaMainnet } from "./network";

const lamports = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const parsedAccounts = z.object({
  context: z.object({slot:z.number().int().nonnegative()}),
  value: z.array(z.object({
    account: z.object({data:z.object({parsed:z.object({info:z.object({
      mint:z.string(), owner:z.string(), state:z.string(),
      tokenAmount:z.object({amount:z.string().regex(/^\d+$/), decimals:z.number().int().min(0).max(24)}),
    })})})}),
  })),
});

export function address(input: string) {
  if (input.length < 32 || input.length > 44 || bs58.decode(input).length !== 32) throw new Error("Enter a valid Solana address.");
  return input;
}

async function rpc(method: string, params: unknown[]) {
  const url = new URL(process.env.SOLANA_RPC_URL || solanaMainnet.rpc);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("The Solana RPC configuration is invalid.");
  const response = await fetch(url,{
    method:"POST",cache:"no-store",headers:{"Content-Type":"application/json"},
    signal:AbortSignal.timeout(9_000),body:JSON.stringify({jsonrpc:"2.0",id:1,method,params}),
  });
  if (!response.ok) throw new Error("Solana RPC unavailable ("+response.status+").");
  const envelope = z.object({result:z.unknown().optional(),error:z.unknown().optional()}).parse(await response.json());
  if (envelope.error || envelope.result === undefined) throw new Error("Solana RPC could not complete this read.");
  return envelope.result;
}

let verifiedUntil = 0;
async function verifyCluster() {
  if (verifiedUntil > Date.now()) return;
  if (await rpc("getGenesisHash",[]) !== solanaMainnet.genesis) throw new Error("Solana endpoint is not mainnet.");
  verifiedUntil = Date.now() + 300_000;
}

export type Holding = {mint:string; raw:string; decimals:number; program:"native"|"SPL"|"Token-2022"; restriction:"none"|"locked"|"unreviewed"};

export async function walletBalances(owner: string) {
  address(owner);
  await verifyCluster();
  const [native, ...tokenGroups] = await Promise.allSettled([
    rpc("getBalance",[owner,{commitment:"confirmed"}]).then(value => z.object({context:z.object({slot:z.number()}),value:lamports}).parse(value)),
    ...[solanaMainnet.tokenProgram,solanaMainnet.token2022].map(programId => rpc("getTokenAccountsByOwner",[
      owner,{programId},{encoding:"jsonParsed",commitment:"confirmed"},
    ]).then(value => parsedAccounts.parse(value))),
  ] as const);
  if (native.status === "rejected") throw new Error("Native SOL balance is unavailable.");
  const holdings: Holding[] = [{mint:solanaMainnet.nativeMint,raw:String(native.value.value),decimals:9,program:"native",restriction:"none"}];
  const notes: string[] = [];
  for (const [index, group] of tokenGroups.entries()) {
    const program = index === 0 ? "SPL" : "Token-2022";
    if (group.status === "rejected") {notes.push(program + " balances could not be read.");continue;}
    const totals = new Map<string,Holding>();
    for (const item of group.value.value) {
      const info = item.account.data.parsed.info;
      if (info.owner !== owner || info.tokenAmount.amount === "0") continue;
      const restriction = info.state !== "initialized" ? "locked" : program === "Token-2022" ? "unreviewed" : "none";
      const key = [info.mint,info.tokenAmount.decimals,restriction].join("/");
      const prior = totals.get(key);
      const raw = (BigInt(prior?.raw ?? "0") + BigInt(info.tokenAmount.amount)).toString();
      totals.set(key,{mint:info.mint,raw,decimals:info.tokenAmount.decimals,program,restriction});
    }
    holdings.push(...totals.values());
  }
  return {owner,holdings,cluster:solanaMainnet.cluster,slot:native.value.context.slot,observedAt:new Date().toISOString(),notes};
}

export async function walletActivity(owner:string) {
  address(owner);
  await verifyCluster();
  const rows=z.array(z.object({
    signature:z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{80,90}$/),slot:z.number().int().nonnegative(),
    err:z.unknown().nullable(),blockTime:z.number().int().nullable(),confirmationStatus:z.enum(["processed","confirmed","finalized"]).nullable().optional(),
  })).parse(await rpc("getSignaturesForAddress",[owner,{limit:20,commitment:"confirmed"}]));
  return {cluster:solanaMainnet.cluster,items:rows.map(row=>({
    signature:row.signature,slot:row.slot,blockTime:row.blockTime,state:row.err?"Failed":row.confirmationStatus==="finalized"?"Finalized":"Confirmed",
  }))};
}
