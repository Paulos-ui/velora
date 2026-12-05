import {predictMarkets} from "@/integrations/predict";
export async function GET() {
  try {return Response.json(await predictMarkets(),{headers:{"Cache-Control":"public, max-age=15"}});}
  catch {return Response.json({error:"The official PREDICT market accounts could not be read from this mainnet RPC. Try again or configure a provider with program-account access."},{status:503});}
}
