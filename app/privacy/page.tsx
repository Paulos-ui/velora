import type { Metadata } from "next";
import { LegalPage, type Section } from "@/components/home/legal-page";

export const metadata: Metadata = { title: "Privacy Policy", description: "What Velora collects, why, and what it never holds." };

const sections: Section[] = [
  [
    "What we never hold",
    [
      "Velora never holds your private keys, your seed phrase or your funds. Every transaction is signed by your own wallet. Wallets created at sign-in are managed by Privy and can be exported by you at any time.",
    ],
  ],
  [
    "What we collect",
    [
      "Sign-in: when you sign in, Privy shares with us your account ID, your Solana wallet address and the login method you chose (for example your email address or Google account email).",
      "Activity: trades and floors you place through Velora, with their on-chain transaction signatures, so we can show your portfolio and receipts. This activity is public on the Solana blockchain anyway.",
      "Profile: the Velora username you choose, if you choose one.",
      "Newsletter: the email address you enter in the footer, if you subscribe.",
      "Abuse protection: a one-way hash of your IP address, kept for up to an hour to rate-limit requests.",
    ],
  ],
  [
    "How we use it",
    [
      "To run the product: show your positions, build transactions for you to sign and keep a record of receipts. To send the updates you subscribed to. To protect the service from abuse. We do not sell your data and we do not use it for advertising.",
    ],
  ],
  [
    "Who processes it",
    [
      "Privy (sign-in and embedded wallets), Supabase (database), Upstash (rate limiting), Vercel (hosting) and, if you chat with Vee, the AI provider that answers your question. Price data comes from CoinGecko and Jupiter, and markets run on PREDICT; we do not send them your personal data.",
    ],
  ],
  [
    "Your choices",
    [
      "You can unsubscribe from emails at any time with the link in each email. You can ask us to delete your account data; on-chain transactions cannot be deleted by anyone. To make a request, contact us on X at @veloramarketxyz.",
    ],
  ],
];

export default function Privacy() {
  return <LegalPage title="Privacy Policy" updated="December 5, 2026" sections={sections} />;
}
