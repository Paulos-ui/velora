import "server-only";
import { PrivyClient } from "@privy-io/node";

let client: PrivyClient | undefined;

export const privyConfigured = () => Boolean(process.env.NEXT_PUBLIC_PRIVY_APP_ID && process.env.PRIVY_APP_SECRET);

function privy() {
  if (!privyConfigured()) throw new Error("Sign-in is not configured.");
  client ??= new PrivyClient({ appId: process.env.NEXT_PUBLIC_PRIVY_APP_ID!, appSecret: process.env.PRIVY_APP_SECRET! });
  return client;
}

export class Unauthorized extends Error {}

/** Verifies the Privy access token from `Authorization: Bearer …`. Every write route calls this. */
export async function requireUser(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 4096) throw new Unauthorized("Sign in to continue.");
  try {
    const claims = await privy().utils().auth().verifyAccessToken(token);
    return { userId: claims.user_id, sessionId: claims.session_id };
  } catch {
    throw new Unauthorized("Your session has expired. Sign in again.");
  }
}

/** Solana wallet addresses linked to this Privy user (embedded and external). */
export async function userSolanaWallets(userId: string) {
  const user = await privy().users()._get(userId);
  return user.linked_accounts.flatMap((a) =>
    a.type === "wallet" && "chain_type" in a && a.chain_type === "solana" && "address" in a ? [a.address] : [],
  );
}

/** Throws unless `wallet` is one of the signed-in user's own Solana wallets. */
export async function requireOwnWallet(userId: string, wallet: string) {
  if (!(await userSolanaWallets(userId)).includes(wallet)) throw new Unauthorized("That wallet isn't linked to your account.");
}
