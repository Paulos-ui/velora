import "server-only";
import {Connection,PublicKey} from "@solana/web3.js";
import {PmAmmClient} from "@pm-amm/sdk";
import {i80f48ToNumber,priceFromReserves} from "@pm-amm/sdk/math";
import {marketState,quoteSwap,minOutput} from "./vendor/pm-amm-helpers";
import {solanaMainnet} from "./network";
import {largestBuy} from "@/engines/pool-depth";

export const publishedPredictProgram = "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y";
export function connectPredict() {
  const raw=process.env.SOLANA_RPC_URL || solanaMainnet.rpc;
  const url=new URL(raw);
  if(url.protocol!=="https:"||url.username||url.password)throw new Error("Invalid RPC server configuration.");
  const programId=new PublicKey(process.env.PREDICT_PROGRAM_ID || publishedPredictProgram);
  const collateral=new PublicKey(process.env.PREDICT_COLLATERAL_MINT || solanaMainnet.usdcMint);
  if(programId.toBase58()!==publishedPredictProgram||collateral.toBase58()!==solanaMainnet.usdcMint)throw new Error("Configured PREDICT program or collateral does not match the reviewed mainnet deployment.");
  const connection=new Connection(url.href,{commitment:"confirmed",fetch:(input,init)=>fetch(input,{...init,signal:AbortSignal.timeout(18000)})});
  const verify=Promise.all([connection.getGenesisHash(),connection.getAccountInfo(programId,{commitment:"confirmed",dataSlice:{offset:0,length:0}})]).then(([genesis,program])=>{
    if(genesis!==solanaMainnet.genesis||!program?.executable||program.owner.toBase58()!=="BPFLoaderUpgradeab1e11111111111111111111111") throw new Error("PREDICT program verification failed on Solana mainnet.");
  });
  return {programId,collateral,client:PmAmmClient.readOnly(connection,programId,collateral),verify};
}

export async function predictMarkets() {
  const {client,collateral,programId,verify}=connectPredict();
  const clock=Math.floor(Date.now()/1000);
  const [accounts]=await Promise.all([client.fetchAllMarkets(443),verify]);
  const markets=accounts.filter(({account})=>account.collateralMint.equals(collateral)).map(({account,publicKey})=>{
    const start=account.startTs.toNumber(),end=account.endTs.toNumber(),accrued=account.lastAccrualTs.toNumber();
    const lzero=i80f48ToNumber(account.lZero);
    const liquidity=lzero*Math.sqrt(Math.max(end-clock,1));
    const accruedLiquidity=lzero*Math.sqrt(Math.max(end-accrued,1));
    let price=null;
    if(!account.resolved&&liquidity>0&&accruedLiquidity>0&&end>clock) {
      const scale=liquidity/accruedLiquidity;
      const number=priceFromReserves(i80f48ToNumber(account.reserveYes)*scale,i80f48ToNumber(account.reserveNo)*scale,liquidity);
      if(Number.isFinite(number)&&number>=0&&number<=1)price=number;
    }
    return {id:publicKey.toBase58(),name:Buffer.from(account.name).toString("utf8").replace(/\0+$/,"").trim(),
      startAt:new Date(start*1000).toISOString(),endAt:new Date(end*1000).toISOString(),
      authority:account.authority.toBase58(),yesMint:account.yesMint.toBase58(),noMint:account.noMint.toBase58(),
      collateral:account.collateralMint.toBase58(),price,status:account.resolved?"Resolved":end>clock?"Open":"Awaiting resolution",
      winner:account.resolved?account.winningSide:null,
    };
  }).sort((a,b)=>Number(b.status==="Open")-Number(a.status==="Open")||b.endAt.localeCompare(a.endAt)).slice(0,100);
  return {markets,cluster:solanaMainnet.cluster,provider:"PREDICT pm-AMM",program:programId.toBase58(),observedAt:new Date().toISOString()};
}

export async function predictQuote(id:string, side:"yes"|"no", action:"buy"|"sell", raw:bigint) {
  if(raw<=0n || raw>100_000_000_000n) throw new RangeError("Market estimate amount is outside the supported range.");
  const market=new PublicKey(id);
  const {client,collateral,programId,verify}=connectPredict();
  const [account]=await Promise.all([client.fetchMarket(market),verify]);
  if(!account||!account.collateralMint.equals(collateral))throw new Error("This PREDICT market is not available with the reviewed collateral.");
  const timestamp=Math.floor(Date.now()/1000);
  const state=marketState(account,timestamp);
  if(state.expired||state.resolved)throw new Error("This market no longer accepts swaps.");
  const direction=action==="buy"?(side==="yes"?"usdcToYes":"usdcToNo"):(side==="yes"?"yesToUsdc":"noToUsdc");
  const quote=quoteSwap(account,direction,Number(raw),timestamp);
  const minimum=minOutput(quote,50);
  if(!Number.isSafeInteger(quote.out)||!Number.isSafeInteger(quote.fee)||minimum<=0)throw new Error("This size has no usable quote.");
  const suggestedMax=action==="buy"?largestBuy(amount=>quoteSwap(account,direction,amount,timestamp).out,side==="yes"?state.price:1-state.price):null;
  return {id,program:programId.toBase58(),cluster:solanaMainnet.cluster,side,action,inputRaw:String(raw),
    estimatedOutputRaw:String(quote.out),minimumOutputRaw:String(minimum),feeMicroUsdc:String(quote.fee),slippageBps:50,
    capitalAtRiskMicroUsdc:action==="buy"?String(raw):null,
    suggestedMaxMicroUsdc:suggestedMax==null?null:String(suggestedMax),
    observedAt:new Date(timestamp*1000).toISOString(),refreshAfter:new Date((timestamp+10)*1000).toISOString(),
    authority:account.authority.toBase58(),method:"Spark time-accrued fee-aware SDK reference estimate; an exact signed intent must still be simulated."};
}
