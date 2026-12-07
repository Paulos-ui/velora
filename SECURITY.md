# Security

## Model

- **Non-custodial.** Velora never holds keys or funds. The server builds and simulates each transaction, the user's own wallet signs and sends it, and the server only checks the confirmed signature.
- **The assistant cannot sign.** Vee reads live data and drafts tickets. It has no access to keys and no tool that submits a transaction.
- **Admin by wallet.** Market creation and resolution APIs require a Privy session whose linked Solana wallet is listed in `ADMIN_WALLETS`. On-chain, only the market's authority can resolve it.
- **Server-side secrets only.** The RPC URL, Privy secret, Supabase service key, Redis token and AI key are read on the server. Browser-exposed values are limited to `NEXT_PUBLIC_*` names.
- **Abuse limits.** Write and AI routes are rate-limited through Upstash and fail closed on Vercel when Redis is missing. IP addresses are stored only as one-way hashes.
- **Database.** Every table has row-level security enabled with no public policies; access goes through the server's service role.

## Known risks

- PREDICT is an unaudited, upgradeable program. Each market is resolved by its authority (Velora's admin wallet).
- Prediction markets and leveraged perps can lose the full stake.
- This repository has not had an independent security audit.

## Reporting

Please report issues privately to [@veloramarketxyz](https://x.com/veloramarketxyz) on X rather than in a public issue.
