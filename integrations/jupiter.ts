import "server-only";
import {z} from "zod";
import {solanaMainnet} from "./network";
const raw=z.string().regex(/^\d{1,24}$/);
const schema=z.object({
  inputMint:z.string(),outputMint:z.string(),inAmount:raw,outAmount:raw,otherAmountThreshold:raw,
  slippageBps:z.number().int().min(0).max(100),feeBps:z.number().int().nonnegative().optional(),
  feeMint:z.string().optional(),priceImpact:z.number().optional(),router:z.string().optional(),
  expireAt:z.string().optional(),transaction:z.union([z.null(),z.literal("")]).optional(),
});
export async function solConversionQuote(amount:bigint) {
  if(amount<=0n || amount>10000000000000n) throw new Error("Enter a positive SOL amount within the quote limit.");
  const key=process.env.JUPITER_API_KEY;
  const requestTime=Date.now();
  const url=new URL("https://api.jup.ag/swap/v2/order");
  url.search = new URLSearchParams({
    inputMint:solanaMainnet.nativeMint,outputMint:solanaMainnet.usdcMint,amount:String(amount),slippageBps:"50",
  }).toString();
  const response=await fetch(url,{headers:key?{"x-api-key":key}:{},cache:"no-store",signal:AbortSignal.timeout(18000)});
  if(!response.ok) throw new Error("Jupiter returned HTTP "+response.status+".");
  const data=schema.parse(await response.json());
  if(data.inputMint!==solanaMainnet.nativeMint || data.outputMint!==solanaMainnet.usdcMint ||
    BigInt(data.inAmount)!==amount || BigInt(data.otherAmountThreshold)>BigInt(data.outAmount) || BigInt(data.outAmount)===0n) throw new Error("Jupiter did not return a usable quote.");
  return {quote:data,cluster:solanaMainnet.cluster,provider:"Jupiter",observedAt:new Date(requestTime).toISOString(),
    refreshAfter:new Date(Math.min(requestTime+15000, data.expireAt && Number.isFinite(Date.parse(data.expireAt)) ? Date.parse(data.expireAt):Infinity)).toISOString()};
}
