import "server-only";
import { requireOwnWallet, Unauthorized } from "./session";

/** Wallets allowed to create and resolve Velora markets (ADMIN_WALLETS, comma-separated). */
export function adminWallets() {
  return (process.env.ADMIN_WALLETS ?? "")
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean);
}

export class Forbidden extends Error {}

/** The signed-in user must own `wallet`, and `wallet` must be an admin wallet. */
export async function requireAdmin(userId: string, wallet: string) {
  if (!adminWallets().includes(wallet)) throw new Forbidden("This wallet isn't a Velora admin.");
  await requireOwnWallet(userId, wallet);
}

export { Unauthorized };
