import type { Metadata } from "next";
import { LiveBoard } from "@/components/board/live-board";
import { Nav } from "@/components/site/nav";
import { TractionStrip } from "@/components/markets/traction-strip";
import styles from "./markets.module.css";

export const metadata: Metadata = { title: "Markets" };

export default function MarketsPage() {
  return (
    <>
      <Nav />
      <main id="main" className={styles.page}>
        <header className={styles.head}>
          <h1>Prediction Markets</h1>
          <p>Real questions on crypto, sports, politics and culture. Pick YES or NO in one click, straight from your wallet. Every share pays $1 if it wins.</p>
        </header>
        <TractionStrip />
        <LiveBoard view="gallery" />
      </main>
    </>
  );
}
