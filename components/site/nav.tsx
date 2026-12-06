"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { usePrivy } from "@privy-io/react-auth";
import { SignInButton } from "@/components/auth/sign-in-button";
import { AccountBar } from "@/components/account/account";
import { Wordmark as Lockup } from "@/components/brand/logo";
import { useAdmin } from "@/components/admin/use-admin";
import styles from "./nav.module.css";

const links = [
  { href: "/markets", label: "Markets" },
  { href: "/perps/SOL", label: "Perps", match: "/perps" },
  { href: "/portfolio", label: "Portfolio" },
];

export function Wordmark() {
  return (
    <Link href="/" className={styles.brand} aria-label="Velora, home">
      <Lockup className={styles.wordmark} />
    </Link>
  );
}

function SignedIn() {
  const { ready, authenticated } = usePrivy();
  if (ready && authenticated) return <AccountBar />;
  return <SignInButton className={styles.signIn} />;
}

function AdminLink({ path }: { path: string }) {
  const access = useAdmin();
  if (!access?.admin) return null;
  return (
    <Link href="/admin" className={styles.admin} aria-current={path.startsWith("/admin") ? "page" : undefined}>
      Admin
    </Link>
  );
}

export function Nav() {
  const path = usePathname();
  return (
    <header className={styles.nav}>
      <Wordmark />
      <nav aria-label="Main" className={styles.links}>
        {links.map((l) => (
          <Link key={l.href} href={l.href} aria-current={path.startsWith(l.match ?? l.href) ? "page" : undefined}>
            {l.label}
          </Link>
        ))}
        {process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <AdminLink path={path} /> : null}
      </nav>
      {process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <SignedIn /> : <SignInButton className={styles.signIn} />}
    </header>
  );
}
