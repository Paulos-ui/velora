import {z} from "zod";
import {decimalUnits} from "@/engines/amounts";
import {rateLimit} from "@/lib/server/rate-limit";
import {predictQuote} from "@/integrations/predict";
const query=z.object({id:z.string().regex(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/),side:z.enum(["yes","no"]),direction:z.enum(["buy","sell"]),amount:z.string().max(18)});
export async function GET(request:Request){
  const input=query.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if(!input.success)return Response.json({error:"Check market, side and amount."},{status:400});
  let raw:bigint;
  try{raw=decimalUnits(input.data.amount,6);}catch{return Response.json({error:"Use an amount with no more than six decimals."},{status:400});}
  try{
    if(!(await rateLimit("predict-quote",15,60)))return Response.json({error:"Market quote service is busy."},{status:429});
    return Response.json(await predictQuote(input.data.id,input.data.side,input.data.direction,raw),{headers:{"Cache-Control":"no-store"}});
  }catch(error){
    const message=error instanceof Error&&/^(This market|This PREDICT|This size|Market estimate)/.test(error.message)?error.message:"This outcome estimate is unavailable.";
    return Response.json({error:message},{status:409});
  }
}
