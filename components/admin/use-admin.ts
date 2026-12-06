"use client";

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";

type Access = { admin: boolean; wallets: string[]; linked: string[] };
const cache = new Map<string, Promise<Access | null>>();

/** Admin access for the signed-in account, asked once per account per page load. Null while unknown or signed out. */
export function useAdmin(): Access | null {
  const { ready, authenticated, user, getAccessToken } = usePrivy();
  const [access, setAccess] = useState<Access | null>(null);
  const id = ready && authenticated ? (user?.id ?? null) : null;

  useEffect(() => {
    if (!id) {
      setAccess(null);
      return;
    }
    let live = true;
    if (!cache.has(id))
      cache.set(
        id,
        (async () => {
          const token = await getAccessToken();
          const response = await fetch("/api/admin/me", { headers: token ? { Authorization: `Bearer ${token}` } : {}, cache: "no-store" });
          if (!response.ok) throw new Error("unavailable");
          return (await response.json()) as Access;
        })().catch(() => {
          cache.delete(id);
          return null;
        }),
      );
    cache.get(id)!.then((a) => live && setAccess(a));
    return () => {
      live = false;
    };
  }, [id, getAccessToken]);

  return access;
}
