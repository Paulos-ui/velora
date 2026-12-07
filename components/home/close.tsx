import Link from "next/link";
import { Wordmark } from "@/components/brand/logo";
import { appUrl } from "@/lib/app-url";
import { Subscribe } from "./subscribe";
import styles from "./home.module.css";

type Partner = { name: string; href: string; logo: string; lockup?: boolean; note?: string; invert?: boolean };

// The services Velora actually runs on, with each project's own published logo (public/partners).
// Lock-ups already carry the name; marks are paired with the name in our type.
const partners: Partner[] = [
  { name: "Solana", href: "https://solana.com", logo: "/partners/solana.svg", lockup: true },
  { name: "Jupiter", href: "https://jup.ag", logo: "/partners/jupiter.svg" },
  { name: "CoinGecko", href: "https://www.coingecko.com/en/api", logo: "/partners/coingecko.svg", lockup: true, note: "Price data by" },
  { name: "PREDICT pm-AMM", href: "https://predict-pm-amm.dev", logo: "/partners/predict.png" },
  { name: "Privy", href: "https://www.privy.io", logo: "/partners/privy.png" },
];

function PartnerTile({ p, hidden }: { p: Partner; hidden?: boolean }) {
  return (
    <a href={p.href} target="_blank" rel="noreferrer" className={styles.partner} tabIndex={hidden ? -1 : undefined} aria-label={hidden ? undefined : p.name}>
      {p.note && <span className={styles.partnerNote}>{p.note}</span>}
      {/* eslint-disable-next-line @next/next/no-img-element -- small static brand files */}
      <img src={p.logo} alt="" className={p.lockup ? styles.partnerLockup : styles.partnerMark} data-invert={p.invert || undefined} />
      {!p.lockup && <span>{p.name}</span>}
    </a>
  );
}

export function Partners() {
  return (
    <section className={styles.partners} aria-labelledby="stack-title">
      <h2 id="stack-title" className={styles.partnersTitle}>
        Powered by
      </h2>
      <div className={styles.railViewport}>
        <div className={styles.names}>
          <div className={styles.group}>
            {partners.map((p) => (
              <PartnerTile key={p.name} p={p} />
            ))}
          </div>
          <div className={styles.group} aria-hidden="true">
            {partners.map((p) => (
              <PartnerTile key={`copy-${p.name}`} p={p} hidden />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Close() {
  return (
    <>
      <section className={styles.close} aria-labelledby="close-title">
        <div className={styles.arc} aria-hidden="true" />
        <div className={styles.closeCard}>
          <h2 id="close-title" className={styles.closeTitle}>
            Ready to trade on
            <br />
            what you think happens next?
          </h2>
          <a href={appUrl()} className={styles.closeCta}>
            Launch Velora
          </a>
        </div>
      </section>
      <footer className={styles.footer}>
        <div className={styles.footerGrid}>
          <Wordmark className={styles.footerMark} />
          <nav aria-labelledby="footer-velora" className={styles.footerCol}>
            <h2 id="footer-velora">Velora</h2>
            <Link href="/about">Docs</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/markets">Markets</Link>
            <Link href="/privacy">Privacy Policy</Link>
            <Link href="/terms">Terms of Use</Link>
          </nav>
          <nav aria-labelledby="footer-connect" className={styles.footerCol}>
            <h2 id="footer-connect">Connect</h2>
            <a href="https://x.com/veloramarketxyz" target="_blank" rel="noreferrer">
              X (Twitter)
            </a>
            <a href="https://github.com/Paulos-ui" target="_blank" rel="noreferrer">
              GitHub
            </a>
          </nav>
          <div className={styles.footerCol}>
            <h2>Subscribe</h2>
            <Subscribe />
          </div>
          <a href={appUrl()} className={styles.footerCta}>
            Launch app
          </a>
        </div>
        <p className={styles.footerNote}>
          Not financial advice. Prediction markets and leveraged perps can lose your whole stake. PREDICT is unaudited and resolved by its
          market authority. Price data provided by CoinGecko. Built on Solana.
        </p>
      </footer>
    </>
  );
}
