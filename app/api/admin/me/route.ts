import { adminWallets } from "@/lib/server/admin";
import { failure } from "@/lib/server/respond";
import { requireUser, userSolanaWallets } from "@/lib/server/session";

/** Whether the signed-in account holds an admin wallet. Drives the Admin entry in the nav and wallet panel. */
export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const admins = adminWallets();
    const linked = await userSolanaWallets(user.userId);
    const mine = linked.filter((w) => admins.includes(w));
    return Response.json({ admin: mine.length > 0, wallets: mine, linked }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error, [], "Couldn't check admin access.");
  }
}
