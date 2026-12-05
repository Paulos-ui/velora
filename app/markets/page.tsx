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
          <p>Velora's own markets, created and resolved on Solana. Every market states how it will be resolved before you trade.</p>
        </header>
        <LiveBoard view="gallery" />
      </main>
    </>
  );
}
