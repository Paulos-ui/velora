import styles from "./home.module.css";

const questions: [string, string][] = [
  [
    "What is Velora?",
    "A place to trade on what happens next: Kalshi and Velora's own prediction markets on Solana, Jupiter perps on SOL, ETH and BTC, and floors that pay out if a price falls. All on Solana, all from your own wallet.",
  ],
  [
    "Who holds my money?",
    "You do. Velora builds each transaction and your wallet signs it. Velora never holds your keys or your funds, and you can export the wallet at any time.",
  ],
  [
    "Do I need a crypto wallet to start?",
    "No. Sign in with Google or email and Privy creates a Solana wallet for you. If you already have Phantom or Solflare, connect it instead.",
  ],
  [
    "What does a price like 40¢ mean?",
    "Each YES share pays $1 if the event happens and nothing if it doesn't. At 40¢ the market puts the chance at about 40%.",
  ],
  [
    "Who creates and resolves the markets?",
    "Velora does. Each market is created on-chain on the PREDICT pm-AMM by Velora's admin wallet, which is the only wallet that can resolve it. Every market states its resolution source before anyone trades.",
  ],
  [
    "What is a floor?",
    "A PREDICT market that pays $1 a share if SOL, ETH or BTC closes below a line. Velora shows a fair price from CoinGecko volatility next to it, so you can see when protection is cheap.",
  ],
  [
    "Who is Vee?",
    "Vee is Velora's assistant, the little green bot in the corner. It can find markets, explain prices and draft a ticket for you. It never trades or signs: only your wallet can.",
  ],
  [
    "What are the risks?",
    "You can lose your whole stake. Leveraged perps can be liquidated. PREDICT is unaudited and each market is resolved by its market authority. Start small.",
  ],
];

/** Every answer visible at once, in a ruled grid. */
export function Faq() {
  return (
    <section id="faq" className={styles.faqSection} aria-labelledby="faq-title">
      <h2 id="faq-title" className={styles.faqTitle}>
        Frequently asked questions
      </h2>
      <div className={styles.faqGrid}>
        {questions.map(([q, a]) => (
          <div key={q} className={styles.faqItem}>
            <h3>{q}</h3>
            <p>{a}</p>
          </div>
        ))}
      </div>
    </section>
  );
}
