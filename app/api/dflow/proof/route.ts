import { proofVerified } from "@/integrations/venues/dflow";
import { base58 } from "@/lib/server/respond";

/** Whether DFlow Proof has verified a wallet (public information from proof.dflow.net). */
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet") ?? "";
  if (!base58.test(wallet)) return Response.json({ error: "Check the wallet address." }, { status: 400 });
  try {
    return Response.json({ verified: await proofVerified(wallet) }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ error: "Couldn't reach DFlow Proof. Try again shortly." }, { status: 502 });
  }
}
