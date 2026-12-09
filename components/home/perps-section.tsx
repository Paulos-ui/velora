import { AssetCards } from "./assets";
import styles from "./home.module.css";

/** Perps in plain words, with one live card per market. The full chart lives in the app. */
export function PerpsSection() {
  return (
    <section className={styles.chapter} aria-labelledby="perps-title">
      <div className={styles.head}>
        <p className={styles.kicker}>Perps · Jupiter on Solana</p>
        <h2 id="perps-title" className={styles.title}>
          Go long or short on SOL, ETH and BTC.
        </h2>
        <div>
          <p className={styles.body}>
            Pick a direction, a stake and up to 50× leverage. Before you sign, Velora shows your entry and the price where the position
            would be liquidated. Jupiter&apos;s keepers fill the order on-chain.
          </p>
        </div>
      </div>
      <AssetCards />
      <p className={styles.source}>Live price from Jupiter. 30-day change: <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">price data by CoinGecko</a>.</p>
    </section>
  );
}
