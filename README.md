<p align="center">
  <img src="app/icon.svg" width="56" alt="Velora" />
</p>

<h1 align="center">velora</h1>

<p align="center"><b>Trade what happens next, on Solana, from your own wallet.</b></p>

<p align="center">
  Velora's own prediction markets · Jupiter perps · price floors · Vee, a guide that never signs
</p>

---

Velora is a trading app on **Solana mainnet** with three ways to take a view on the future:

- **Markets.** Yes-or-no questions that Velora writes, seeds and resolves on-chain.
- **Perps.** Long or short SOL, ETH and BTC on Jupiter.
- **Floors.** Markets that pay out if a price falls, priced against CoinGecko volatility.

People sign in with Google, email, X or the wallet they already use. Velora builds each transaction and the person's own wallet signs it. Velora never holds a key or a dollar.

## Contents

- [Why Velora](#why-velora)
- [What's inside](#whats-inside)
- [How a trade moves](#how-a-trade-moves)
- [A PREDICT market page](#a-predict-market-page)
- [Running the markets (admin)](#running-the-markets-admin)
- [Meet Vee](#meet-vee)
- [How CoinGecko API is used](#how-coingecko-api-is-used)
- [How Solana is used](#how-solana-is-used)
- [Screenshots](#screenshots)
- [Built from 1 December](#built-from-1-december)
- [Architecture](#architecture)
- [Run it locally](#run-it-locally)
- [Environment](#environment)
- [Deploy to Vercel](#deploy-to-vercel)
- [Testing and verification](#testing-and-verification)
- [Safety limits](#safety-limits)
- [Limitations](#limitations)
- [Credits](#credits)
- [License](#license)

## Why Velora

Most people never try a prediction market. The idea is simple; the details are not. Who decides the outcome? What source do they use? What do I lose if I'm wrong? On most venues those answers are buried.

Velora puts them first:

| Problem | What Velora does |
| --- | --- |
| Unclear resolution | Every market states **how it resolves** on its page before anyone trades. |
| Questions written for traders, not people | Velora writes its own questions, in plain words, across seven categories: crypto, politics, sports, economy, tech, culture and world. |
| Wallet setup scares newcomers | Privy gives social logins an embedded Solana wallet. The user can export it at any time. |
| "Is this price fair?" | Floors show a **fair price** next to the market price, from CoinGecko's 30-day volatility. |
| Leverage hides its risk | The perps ticket draws the **liquidation line** on the chart before you sign. |
| Help that oversteps | Vee explains and drafts, and has no way to sign anything. |

## What's inside

| Surface | Route | What it does |
| --- | --- | --- |
| Landing | `/` | Live markets in the hero, how a trade works in three panels, perps, settlement receipts, FAQ and newsletter. |
| Markets | `/markets` | Picture cards for every live market: Velora's own and other PREDICT markets, plus Kalshi markets when a DFlow key is set. Search, filter by source and category, and tap YES or NO to open the ticket. |
| Market page | `/markets/predict/[id]` | Question, description, resolution source, close time and a live quote ticket with a price-impact guard. |
| Perps | `/perps/SOL` · `ETH` · `BTC` | Market picker with live 24h change, volume, high/low, borrow rates and free liquidity from Jupiter. A trading chart (1m to 1D candles with volume, moving averages, Bollinger Bands, VWAP, RSI and MACD panes, trend-line, horizontal-line and measure tools, log and percent scales, PNG export, full screen), an order panel (Long/Short, collateral with a leverage pill, % of balance), and Positions, Orders and History beside an account card. |
| Floors | `/floors` | Downside markets on SOL, ETH and BTC, each with a fair price. Settled floors show a receipt: CoinGecko's price at expiry beside the on-chain result. |
| Portfolio | `/portfolio` | Profile with points, streak and connected accounts (X, Google, email); total value, cash, unrealised and realised PnL; open positions, the Velora activity journal and Jupiter perps fills. |
| Admin | `/admin` | Create, seed and resolve markets. Admin wallets only. |
| Docs · Blog | `/about` · `/blog` | How Velora works, its architecture and sources, and product notes. |
| Legal | `/terms` · `/privacy` | Plain-language terms and privacy policy. |

## Account bar

Once signed in, the header shows three controls:

- **Points.** A running total worked out from confirmed activity only: 10 per confirmed trade, 1 per $10 of USDC traded, 5 per day of the trading streak, 50 for a username and 50 for connecting X. Points have no cash value.
- **Balance.** USDC and SOL with their dollar value, plus **Deposit** (address and card on-ramp) and **Withdraw** (a plain USDC or SOL transfer to an address you paste, built and simulated by the server and signed by your wallet).
- **Wallet panel.** Slides in from the right: username, address with copy, total balance, Deposit / Withdraw / Swap (Jupiter), active positions and assets, export key and log out.

## How a trade moves

```
 you                 Velora server                    Solana mainnet
  │  pick side+stake      │                                 │
  │──────────────────────▶│ check session + wallet owner    │
  │                       │ build unsigned v0 transaction   │
  │                       │ simulate ──────────────────────▶│
  │◀──────────────────────│ ticket: shares, fees, impact    │
  │  sign in own wallet   │                                 │
  │─────────────────────────────────────────── send ───────▶│
  │                       │ confirm signature, read result ◀│
  │◀──────────────────────│ receipt + journal entry         │
```

1. The server checks the request against the signed-in Privy user and confirms the wallet belongs to them.
2. It builds an unsigned v0 transaction with the user as fee payer and **simulates it on mainnet**. If simulation fails, nothing is sent and the user sees the reason.
3. The user's wallet signs and sends the transaction.
4. The server reads the confirmed transaction, checks who signed it and which program it called, and records the result.

Jupiter perps take two steps. The user signs a *request*, then Jupiter's keeper fills it at the oracle price within the slippage limit, or refunds it.

## A PREDICT market page

Every PREDICT market has its own page at `/markets/predict/<market address>`:

- **Chance of Yes over time.** The chart is drawn from the market's own swap transactions on Solana (`/api/predict/trades`), ending at the live price. A new market shows no line until its first trade; nothing is back-filled.
- **Recent trades.** Each swap shows the wallet, side, shares, price and amount, and links to the transaction on Solscan.
- **Buy and sell.** The ticket buys Yes or No with USDC, or sells shares back to the pool. Every quote is simulated on mainnet before the wallet signs.
- **Your position** (`/api/predict/position`) shows your Yes and No shares and their value.
- **Claim winnings.** Once the market is resolved, winning shares pay $1 USDC each. The Claim button builds the `claim_winnings` instruction (`/api/predict/claim`), the wallet signs it, and the server confirms the USDC received. Resolved positions also show a Claim link on the Portfolio page.

Closed and resolved markets leave the board, but their pages stay open so holders can claim.

Velora's own activity (open markets, traders, trades and USDC volume across every market created by the admin wallet, read from Solana and refreshed at most every two minutes) is available to the team at `/api/traction`. It is not shown on the public pages. Velora's admin wallets are not counted as traders.

## Kalshi markets via DFlow

> **Not switched on at veloramarket.xyz.** This needs a DFlow API key with prediction-market access, which the live site does not have. Without one, the board shows no Kalshi markets.

DFlow tokenises Kalshi markets as SPL tokens on Solana. Velora lists active Kalshi events (with their pictures) from DFlow's metadata API and trades them in-app:

1. The ticket asks DFlow's `/order` for a price (no wallet needed).
2. On **Buy**, the server checks the wallet is the user's own and verified by DFlow Proof, takes the outcome mint from Velora's own read of DFlow (never from the browser), and asks `/order` for an unsigned transaction.
3. The user's wallet signs and sends it. Async orders are followed through `/order-status` until filled.

Buying Kalshi outcomes needs a one-time identity check with [DFlow Proof](https://dflow.net/proof). Velora sends the user there with a signed ownership message and they come back to the market. The market list needs `DFLOW_API_KEY` ([request one](https://pond.dflow.net/build/api-key)); without it, Kalshi markets are simply not shown.

## Running the markets (admin)

Velora's markets live on the PREDICT pm-AMM program (`GV1FMG…N16y`). Anyone can create a market there. The creating wallet becomes the market's **authority**: the only wallet that can resolve it. It also earns half of the 2% trading fee.

The board shows every open PREDICT market with a live price. Markets whose authority is listed in `ADMIN_WALLETS` are marked **By Velora** and listed first; the rest are labelled **On-chain**, and their page says the creator resolves them.

**To open a market:**

1. Put your Solana wallet address in `ADMIN_WALLETS`, then sign in with that wallet at `/admin`.
2. Fill in the form:
   - the question (64 bytes at most, the on-chain limit)
   - category, close time and how it resolves
   - an optional description and picture
   - the starting YES price and the USDC seed liquidity
3. Velora builds one transaction that creates the market and deposits the seed. Your wallet signs it.
4. Once it confirms, the market appears on the board with its category, description and resolution source. Those details are stored in Supabase.

**Many at once:** the **Add many markets** box takes one market per line:

```
Question | category | picture URL | YES price ¢ | close date | how it resolves
Will BTC close above $150k on Dec 31? | crypto | https://… | 30 | 2026-12-31 | CoinGecko BTC/USD close
```

**Fill with live odds** adds starter lines for you: questions from Kalshi's public feed with Kalshi's live mid price as the starting YES price (closing a day before Kalshi's own close and resolving the same way), plus BTC, ETH and SOL price-target markets priced from CoinGecko spot and 30-day volatility. Edit or delete lines before you sign.

Only the question is required. Up to 40 lines per batch; each market is created and seeded in turn (default seed $5) and your wallet signs each one.

**To resolve:** after the close, choose **Resolve YES** or **Resolve NO** on `/admin`. Your wallet signs the resolution, it's recorded on-chain, and holders of the winning side can redeem.

**Adding liquidity:** open **Liquidity** on a market under "Your markets". It shows what the pool is worth now, the largest easy trade, and an estimate of that trade size after you add more. Your wallet signs the deposit, and PREDICT keeps the price where it was.

**Getting the seed back:** the same panel has two more steps:

1. **Withdraw liquidity** burns your LP shares, with any accrued residuals, into YES and NO tokens.
2. Before resolution, **Redeem pairs** turns matched YES + NO back into USDC. After resolution, **Claim winnings** pays $1 for each winning token.

Withdrawing removes the market's liquidity, so do it once trading should stop. Unmatched tokens pay only if their side wins. About 0.01 SOL of account rent per market cannot be reclaimed, because PREDICT has no close instruction.

**Floors from the same form:** name a market like `SOL -5% by Dec 31 16:00 UTC` and it also appears on `/floors`, priced against CoinGecko.

> Seed liquidity is real USDC. On a pm-AMM, liquidity providers typically get back about half of the seed by the close. That is the cost of making a market.

## Meet Vee

Vee is the small green bot in the corner of every page. It answers from the same live data the app uses:

| Tool | What Vee can do |
| --- | --- |
| `search_markets` | Find open Velora markets by topic or category. |
| `get_price` · `get_candles` | Spot price, 24-hour change and recent candles from CoinGecko. |
| `quote_floors` | Compare floor prices with their fair value. |
| `get_perp_positions` | Read the signed-in user's open Jupiter positions. |
| `token_safety` | Check a Solana token's mint and freeze authority, holders and trust signals. |
| `prepare_ticket` | Draft a market or perps ticket that opens on screen, pre-filled, for the user to review. |

Vee has no signing tool and no access to keys. It runs on any OpenAI-compatible provider (OpenAI, OpenRouter or Groq), rate-limited per user. It answers in short, plain sentences and says where each number came from.

## How CoinGecko API is used

CoinGecko answers the question a trader should ask before every crypto trade: **is this price fair?**

| Where | What CoinGecko data does | Endpoint |
| --- | --- | --- |
| **Fair-price check on crypto market tickets** | For questions like "Will BTC be below $40,000 on Dec 31?", the ticket shows CoinGecko spot, 30-day realised volatility and a fair YES price beside the pool's YES price, then says in plain words which side is the better value. | `/simple/price`, `/coins/{id}/market_chart/range` |
| **Settlement check** | Once a crypto market closes, its page shows CoinGecko's price at the close (16:00 UTC), which side that makes the winner, and whether the on-chain result matches. | `/coins/{id}/market_chart/range` |
| **Opening prices** | The admin desk opens BTC, ETH and SOL price markets at a starting price set from CoinGecko spot and volatility, and each one resolves on CoinGecko's price. | `/simple/price`, `/coins/{id}/market_chart/range` |
| **Floors** | Downside and upside markets priced against CoinGecko volatility, with a receipt of CoinGecko's price at expiry next to the on-chain result. | `/coins/{id}/market_chart/range` |
| **Landing and perps cards** | 30-day candles and change for SOL, ETH and BTC. | `/coins/{id}/ohlc` |
| **Vee** | Price, candle and Solana token-safety tools, each answer citing CoinGecko and the time. | `/simple/price`, `/coins/{id}/ohlc`, `/onchain/networks/solana/tokens/{mint}/info` |

The fair price is a driftless lognormal estimate: P(YES) from spot, the target, time to close and CoinGecko 30-day realised volatility (`engines/fair-price.ts`, `services/fair-price.ts`, `GET /api/fair-price`). It is a reference, not advice, and the ticket says so. Every surface that shows CoinGecko data links back to CoinGecko.

## How Solana is used

- **PREDICT pm-AMM** (`GV1FMG…N16y`): Velora creates, seeds, trades, resolves and claims its markets with instructions the user's own wallet signs. Prices and quotes are read from the program's accounts.
- **Jupiter Perpetuals** (`PERPHj…QJu`): long and short SOL, ETH and BTC, with positions decoded from their on-chain accounts.
- **DFlow** (optional, off on the live site): Kalshi markets as SPL tokens on Solana, traded in-app.
- **Wallets**: Privy gives newcomers an embedded Solana wallet they can export; existing wallets connect directly. Velora never holds keys or signs for anyone.
- **Proof**: every trade links to its transaction on Solscan, and the page reports a fill only after the transaction is confirmed.

## Screenshots

Real frames from a mainnet session (a 10-cent NO trade).

| Markets | Ticket |
| --- | --- |
| ![Markets board](public/screenshots/board.jpg) | ![Trade ticket with live PREDICT quote](public/screenshots/ticket.jpg) |
| **Filled on Solana** | **Perps** |
| ![Filled with a Solscan link](public/screenshots/filled.jpg) | ![Jupiter perps desk](public/screenshots/perps.jpg) |

## Built from 1 December

This repository's history starts on 5 December 2026, and everything in it was built from then: the markets board and market pages, the PREDICT trade, claim and admin flows, Kalshi via DFlow, Jupiter perps and the chart, Floors, Vee, and the CoinGecko fair-price and settlement checks. `git log` shows each step.

## Architecture

```
app/                 Next.js App Router pages and API routes
  api/admin/*        create · resolve · confirm markets (admin wallets only)
  api/predict/*      quote · order · confirm market trades
  api/perps/*        prices · candles · order · confirm · positions (Jupiter)
  api/vee            Vee's tool-calling loop
components/          UI: board, tickets, perps terminal, admin desk, Vee
integrations/        PREDICT SDK, Jupiter perps (encoded from the on-chain IDL),
                     CoinGecko, Solana RPC, transaction status
services/            board assembly, floors pricing, Vee's tools
engines/             pure maths: amounts, floor fair value
lib/server/          Privy session, admin check, Supabase, rate limits
supabase/migrations  schema with row-level security on every table
proxy.ts             serves the app host at its root when NEXT_PUBLIC_LAUNCH_URL is set
```

**Data sources:**

| Source | Used for |
| --- | --- |
| **PREDICT pm-AMM** | Market accounts, prices and quotes, read straight from the program. Trades, market creation and resolution are user-signed instructions. |
| **Jupiter Perpetuals** (`PERPHj…QJu`) | Position and request PDAs, plus the increase and decrease market requests. Positions are decoded from their accounts. Jupiter's public Perps API supplies 24h market stats, pool borrow rates and liquidity, and each wallet's filled trades. |
| **Coinbase Exchange** | Public `/products/{asset}-USD/candles` for the perps chart: 1m, 5m, 15m, 1h and 1D bars with volume, read in pages of 300 (4h is built from 1h). No key needed. |
| **CoinGecko** | `/coins/{id}/ohlc` for the landing-page candles, `/coins/{id}/market_chart/range` for volatility and settlement prices, `/simple/price` for spot, and `/onchain/.../tokens/{mint}/info` for token safety. Responses are cached in Redis, so one fetch serves every visitor. |
| **DFlow** | Kalshi events, prices and pictures from the metadata API; orders from the trade API; wallet verification from Proof. |
| **Supabase** | Market metadata, profiles, trade journal, newsletter. |
| **Upstash Redis** | Rate limits and shared caches. |

**Stack:** Next.js 16 (App Router, Turbopack), React 19, strict TypeScript, CSS modules, Privy, `@solana/web3.js` and `@solana/kit`, `@pm-amm/sdk`, TradingView Lightweight Charts, GSAP, Supabase, Upstash and zod.

## Run it locally

Requires Node.js 20 or newer.

```bash
git clone https://github.com/Paulos-ui/velora.git
cd velora
npm ci
cp .env.example .env.local     # fill in the keys you have
npm run dev                    # http://127.0.0.1:3000
```

With no keys at all you still get the landing page, markets read from PREDICT, the perps charts and floors. CoinGecko falls back to its public tier, which is rate-limited.

Sign-in, trading, the admin desk, Vee and the journal switch on as you add their keys.

## Environment

Names only. Values go in `.env.local`, which git ignores, or in Vercel's environment settings.

| Variable | Needed for |
| --- | --- |
| `NEXT_PUBLIC_PRIVY_APP_ID`, `PRIVY_APP_SECRET` | Sign-in and embedded wallets |
| `ADMIN_WALLETS` | Who can create and resolve markets (comma-separated addresses) |
| `COINGECKO_DEMO_API_KEY` or `COINGECKO_PRO_API_KEY` | Prices, candles, volatility, token safety |
| `SOLANA_RPC_URL`, `NEXT_PUBLIC_SOLANA_WS_URL` | Mainnet RPC; a paid provider such as Helius is strongly recommended |
| `JUPITER_API_KEY` | Jupiter API (swap routing, from portal.jup.ag) |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Market metadata, profiles, journal, newsletter |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Rate limits and caching. Required on Vercel, where limits fail closed without it. |
| `DFLOW_API_KEY` | Kalshi markets via DFlow |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL` | Vee (`openai`, `openrouter`, `groq` or `anthropic`) |
| `NEXT_PUBLIC_APP_URL`, `NEXT_PUBLIC_LAUNCH_URL` | Public origin, and where "Launch app" points |

**Privy dashboard settings:**

- Enable the login methods the app offers: email, Google, X and wallets. A method left off in the dashboard shows "Something went wrong" when picked.
- Turn on Solana embedded wallets.
- Add every origin you serve from, for example `http://127.0.0.1:3000` and your Vercel domain, under allowed origins.

**Supabase:** run every file in `supabase/migrations` in name order. Each table has row-level security on, and only the server's service role reads or writes.

## Deploy to Vercel

1. Import the GitHub repository in Vercel. The framework preset is detected as Next.js.
2. Add the Supabase and Upstash integrations, or paste their variables by hand. Add the remaining variables from the table above.
3. Run the Supabase migrations against the production database.
4. Deploy, then add the production domain to Privy's allowed origins.
5. Sign in at `/admin` with an admin wallet and open the first market.

## Testing and verification

```bash
npm test             # unit tests: floor pricing, pool depth, amounts, formatting
npm run check        # TypeScript, strict
npm run build        # production build
```

**Checked against mainnet:**

| Check | How | Result |
| --- | --- | --- |
| Perps position PDAs | `node scripts/verify-perps-pda.mjs` | 25 of 25 live accounts match. |
| Perps request PDAs | `node scripts/verify-perps-request-pda.mjs` | 40 of 40 live accounts match. |
| Perps open long and short | `scripts/smoke-perps.mts` (simulation only) | Both succeed, about 91k compute units each. |
| PREDICT quotes | Live pm-AMM accounts | Program and genesis checks pass before any quote. |

**Not yet run end to end with real funds:** a signed market buy, market creation and resolution from `/admin`, and a signed perps open and close. Each needs a funded wallet and live keys.

## Safety limits

- **Per-trade caps:** $1,000 per market trade and per perps collateral. Perps leverage is capped at 50×.
- **Price impact:** market orders above 25% price impact are refused, with a warning from 5%.
- **Admin:** market seeding is capped at $50,000 per market, and admin routes need both a session and a wallet on the allow-list.
- **Every write route:** requires a Privy session and checks that the wallet belongs to the user. Per-user rate limits run in Redis.
- **Vee:** can only prepare tickets.

See [SECURITY.md](SECURITY.md) for the full model.

## Limitations

- PREDICT is unaudited and upgradeable. Velora's admin wallet resolves Velora's markets; other PREDICT markets are resolved by whoever created them.
- Kalshi markets need a DFlow key to list and a DFlow Proof check to buy, and Kalshi's eligibility rules apply.
- New markets are only as deep as their seed liquidity.
- Liquidation prices are estimates before borrow fees; the real level sits slightly closer to entry.
- Jupiter Perps lists only SOL, ETH and BTC, so those are the only perps markets.
- A floor's strike is Velora's reading of the market's name against CoinGecko's price at open.
- Prediction markets and leveraged perps are high-risk. Nothing here is financial advice.

## Credits

- Price data by [CoinGecko](https://www.coingecko.com/).
- Markets on the PREDICT pm-AMM and Kalshi via [DFlow](https://dflow.net/); perps on [Jupiter](https://jup.ag/).
- Sign-in by [Privy](https://www.privy.io/).
- Charts by [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/).
- Fonts: Anybody, Martian Mono and Geist, under the SIL Open Font License (`public/fonts`).

## License

Velora's own code is released under the [MIT License](LICENSE).

Third-party files keep their own terms: the PREDICT and Jupiter files in `integrations/vendor`, and the fonts in `public/fonts` (SIL Open Font License). Logos and pictures of other projects belong to their owners. The Velora name and logo are not covered by the code license.

Built by [@Paulos-ui](https://github.com/Paulos-ui). Follow [@veloramarketxyz](https://x.com/veloramarketxyz) on X.
