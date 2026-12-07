import type { Metadata } from "next";
import { LegalPage, type Section } from "@/components/home/legal-page";

export const metadata: Metadata = { title: "Terms of Use", description: "The terms for using Velora." };

const sections: Section[] = [
  [
    "What Velora is",
    [
      "Velora runs its own prediction markets on Solana and gives you access to Jupiter perpetual futures and floors. It builds transactions that you sign with your own wallet. Velora is not a broker, exchange or custodian, and it does not execute trades on your behalf.",
    ],
  ],
  [
    "Your responsibilities",
    [
      "You are responsible for your wallet, your keys and every transaction you sign. You must be legally allowed to use prediction markets and leveraged products where you live, and you must not use Velora where that is prohibited.",
    ],
  ],
  [
    "Risk",
    [
      "Prediction markets and leveraged perpetual futures are high risk. You can lose your whole stake, and leveraged positions can be liquidated. PREDICT is unaudited and each market is resolved by its market authority. Nothing on Velora, including Vee, is financial advice.",
    ],
  ],
  [
    "Markets and resolution",
    [
      "Velora creates its markets on the PREDICT pm-AMM on Solana and resolves them with its admin wallet, using the resolution source stated on each market. Resolution is final once recorded on-chain. PREDICT and Jupiter are run by third parties with their own terms, and Velora is not responsible for their availability.",
    ],
  ],
  [
    "No warranty",
    [
      "Velora is provided as is, without warranties of any kind. To the extent the law allows, Velora is not liable for losses arising from your use of the product, from on-chain activity or from third-party venues.",
    ],
  ],
  [
    "Changes",
    ["We may update these terms as the product changes. The date at the top shows the latest version. Questions: @veloramarketxyz on X."],
  ],
];

export default function Terms() {
  return <LegalPage title="Terms of Use" updated="December 5, 2026" sections={sections} />;
}
