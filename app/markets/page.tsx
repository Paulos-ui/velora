import type { Metadata } from "next";
import { LiveBoard } from "@/components/board/live-board";
import { Nav } from "@/components/site/nav";
import styles from "./markets.module.css";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <>
      <Nav />
      <main id="main" className={styles.page}>
        <header className={styles.head}>
          <h1>Markets</h1>
          <p>Kalshi markets tokenised on Solana, plus Velora&apos;s own and other on-chain markets. Pick a side, sign once in your own wallet, and every share pays $1 USDC if it wins.</p>
        </header>
        <LiveBoard view="gallery" />
      </main>
    </>
  );
}
