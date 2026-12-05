export type Post = { slug: string; title: string; summary: string; date: string; body: string[] };

/** Product notes from the Velora team. Newest first. */
export const posts: Post[] = [
  {
    slug: "meet-vee",
    title: "Meet Vee, who never signs",
    summary: "Vee is the little green bot in the corner. It can find markets, explain prices and draft a ticket. It cannot move your money.",
    date: "2026-12-05",
    body: [
      "Vee is there to save you clicks and explain things in plain words. Ask it which markets are open, what a 40¢ price means, or what a floor would cost, and it answers from the same live data the markets use, telling you where each number came from.",
      "When you want to act, Vee drafts a ticket: the market, the side, the stake and what you would get back. That ticket opens on your screen for you to review.",
      "It stops there. Vee has no access to your keys and no way to submit a transaction. Every trade on Velora is signed by your own wallet after you have read the ticket.",
    ],
  },
  {
    slug: "why-velora",
    title: "Why we built Velora",
    summary: "Prediction markets should be clear about how they settle and safe to try. So we run our own, on Solana, from your wallet.",
    date: "2026-12-04",
    body: [
      "Most people never trade a prediction market. Not because the idea is hard, but because the details are: who decides the outcome, what source they use, and what you stand to lose are usually buried somewhere you will never read.",
      "So Velora runs its own markets. Every question is written by us, sits in one of seven categories, and states its resolution source on the market page before anyone trades. Each market lives on-chain on the PREDICT pm-AMM on Solana, created and resolved by Velora's admin wallet, so anyone can check the record.",
      "We added two things we kept wishing for. Jupiter perps on SOL, ETH and BTC, with the liquidation price on the ticket before you sign. And floors: markets that pay out if a price falls, shown next to a fair price so you can tell when protection is cheap.",
      "Velora never holds your money. You sign in with Google, email or a wallet you already use, Velora builds each transaction, and only your wallet can sign it.",
    ],
  },
  {
    slug: "pricing-a-floor",
    title: "How Velora prices a floor",
    summary: "A floor pays $1 a share if an asset closes below a line. Here is how we work out what that should cost.",
    date: "2026-12-04",
    body: [
      "A floor is a PREDICT market that pays $1 a share if SOL, ETH or BTC closes below a strike at expiry, and nothing otherwise. Holding it alongside the asset softens a fall, much like a put option.",
      "To judge whether a floor is cheap, Velora works out a fair price. We take spot from CoinGecko and the asset's realised volatility over the last 30 days of CoinGecko daily closes. Fair value is then N(−d₂), where d₂ = (ln(S/K) − σ²T/2) / σ√T: S is spot, K the strike, T the time to expiry and σ the volatility.",
      "If the market's price sits well below fair value, protection is cheap compared with how much the asset has been moving. If it sits above, the market is charging more than recent moves suggest.",
      "Fair value is an estimate, not a promise. Volatility changes, and 30 days of history can miss a regime shift. The floor itself settles on PREDICT's own resolution, not on our number.",
    ],
  },
];

export const findPost = (slug: string) => posts.find((p) => p.slug === slug);

export const postDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
