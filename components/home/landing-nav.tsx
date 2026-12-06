import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { appUrl } from "@/lib/app-url";
import styles from "./landing-nav.module.css";

const links = [
  { href: "#how", label: "How it works" },
  { href: "/floors", label: "Floors" },
  { href: "/about", label: "Docs" },
  { href: "/blog", label: "Blog" },
  { href: "#faq", label: "FAQ" },
];

/** The marketing site's header. The app itself (markets, perps, floors) has its own nav with sign-in. */
export function LandingNav() {
  return (
    <header className={styles.nav}>
      <Link href="/" className={styles.brand} aria-label="Velora, home">
        <Wordmark className={styles.wordmark} />
      </Link>
      <nav aria-label="Main" className={styles.links}>
        {links.map((l) => (
          <a key={l.href} href={l.href}>
            {l.label}
          </a>
        ))}
      </nav>
      <a href={appUrl()} className={styles.launch}>
        Launch app
      </a>
    </header>
  );
}
