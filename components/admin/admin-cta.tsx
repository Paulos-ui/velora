"use client";

import Link from "next/link";
import { useAdmin } from "./use-admin";
import styles from "./admin-cta.module.css";

function Cta() {
  const access = useAdmin();
  if (!access?.admin) return null;
  return (
    <span className={styles.cta}>
      <span>You&apos;re signed in as admin.</span>
      <Link href="/admin" className={styles.go}>
        Create the first market
      </Link>
    </span>
  );
}

/** Shown on an empty board to admin accounts only. */
export function AdminCta() {
  return process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <Cta /> : null;
}

/** Admin strip for the wallet panel. */
export function AdminStrip({ onOpen }: { onOpen?: () => void }) {
  return process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <Strip onOpen={onOpen} /> : null;
}

function Strip({ onOpen }: { onOpen?: () => void }) {
  const access = useAdmin();
  if (!access?.admin) return null;
  return (
    <section className={styles.strip} aria-label="Admin">
      <span className={styles.badge}>Admin</span>
      <p>This wallet creates, seeds and resolves Velora markets.</p>
      <Link href="/admin" className={styles.go} onClick={onOpen}>
        Open admin desk
      </Link>
    </section>
  );
}
