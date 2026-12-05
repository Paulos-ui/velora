export type AboutChapter = { id: string; title: string; headline: string; body: string[]; list?: string[] };

export const aboutChapters: AboutChapter[] = [
  {
    id: "vision",
    title: "Vision",
    headline: "Trade what happens next, from your own wallet.",
    body: [
      "Velora runs its own prediction markets on Solana: clear questions across crypto, politics, sports, economy, tech, culture and world events, each with a stated way it will be resolved. Next to them sit Jupiter perps on SOL, ETH and BTC, and floors that pay out if a price falls.",
    ],
  },
  {
    id: "problem",
    title: "Problem",
    headline: "Unclear rules, hidden risk, no protection.",
    body: [
      "Most people never trade a prediction market because they can't tell how it settles or what they stand to lose. Leverage is sold as upside while the liquidation price hides in a sub-menu. And if you simply hold SOL with a bill due next week, there is no simple way to protect yourself without selling.",
    ],
  },
  {
    id: "how",
    title: "How it works",
    headline: "Market, ticket, wallet, chain.",
    body: [
      "Every Velora market is created on the PREDICT pm-AMM on Solana mainnet by a Velora admin wallet, which is also the only wallet that can resolve it. The board lists only markets whose on-chain authority is a Velora admin, so nothing else can appear on it. Each market states its resolution source before anyone trades.",
      "When you trade, Velora's server builds the transaction and checks the program, market and price limits, then simulates it on mainnet. Your wallet signs, and Velora waits for Solana to confirm before it shows anything as done. Velora never holds your keys.",
      "CoinGecko powers the perps cards, spot prices next to crypto markets, Floors pricing and the settlement evidence for price markets.",
    ],
  },
  {
    id: "guide",
    title: "Your first trade",
    headline: "Sign in, pick a market, review, sign.",
    body: [],
    list: [
      "Sign in with Google, email or your Solana wallet. If you have no wallet, Privy creates one that only you control.",
      "Add USDC to your wallet, plus a little SOL for network fees.",
      "Open Markets and pick a question.",
      "Choose YES or NO and an amount. Read the ticket: shares, fee, worst accepted price, max loss and payout.",
      "Sign. Velora shows the trade as confirmed only after Solana does, with a link to the explorer.",
      "When the market resolves, claim your winnings from Portfolio.",
    ],
  },
  {
    id: "features",
    title: "Features",
    headline: "What you can do today.",
    body: [],
    list: [
      "Velora markets in seven categories, created and resolved on-chain, each with a stated resolution source.",
      "Trade YES or NO from your own wallet, with fees and payout shown before you sign.",
      "Jupiter Perps: long or short SOL, ETH and BTC with the liquidation line always visible.",
      "Floors: protect a holding with a market that pays if the price falls, priced from CoinGecko volatility.",
      "Vee: Velora's assistant. Ask about any market or position; it reads live data and can draft a ticket, but it never signs.",
    ],
  },
  {
    id: "risks",
    title: "Risks & limits",
    headline: "Read this before you trade.",
    body: [
      "You can lose the full amount you put into a prediction market, and you can be liquidated on a perp. Velora shows your maximum loss and liquidation price before you sign, but it cannot remove the risk.",
      "PREDICT's mainnet program is a proof of concept: it is unaudited and upgradeable by a single key. Velora's markets are resolved by Velora's admin wallet using the source stated on each market, so you are trusting that process.",
      "Jupiter Perps fills orders through keepers, so a request can be rejected if the price moves past your limit.",
      "Velora caps trade sizes during launch and is not financial advice. Check whether prediction markets and leveraged products are legal where you live.",
    ],
  },
  {
    id: "sources",
    title: "Sources",
    headline: "Where every number comes from.",
    body: [],
    list: [
      "Prices, charts, volatility and settlement evidence: CoinGecko API (Data provided by CoinGecko).",
      "Velora markets: PREDICT pm-AMM, program GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y on Solana mainnet.",
      "Jupiter Perpetuals: program PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu, IDL read from its on-chain account.",
    ],
  },
];
