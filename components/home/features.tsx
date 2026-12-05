"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import styles from "./home.module.css";

const icon = { width: 22, height: 22, fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

const features = [
  {
    title: "Markets made by Velora",
    body: "Clear yes-or-no questions in seven categories, each with its resolution source stated up front. Trade them on Solana from your own wallet.",
    href: "/markets",
    cta: "Markets",
    glyph: (
      <svg viewBox="0 0 24 24" {...icon}>
        <rect x="3" y="4" width="18" height="16" rx="3" />
        <path d="M3 10h18M9 10v10" />
      </svg>
    ),
  },
  {
    title: "Perps with a real chart",
    body: "Long or short SOL, ETH and BTC on Jupiter, up to 50×. You see the liquidation line before you sign.",
    href: "/perps/SOL",
    cta: "Perps",
    glyph: (
      <svg viewBox="0 0 24 24" {...icon}>
        <path d="M3 17l5-6 4 3 7-9" />
        <path d="M15 5h4v4" />
      </svg>
    ),
  },
  {
    title: "Floors for what you hold",
    body: "Buy protection that pays $1 a share if SOL, ETH or BTC closes below a line, priced against CoinGecko volatility.",
    href: "/floors",
    cta: "Floors",
    glyph: (
      <svg viewBox="0 0 24 24" {...icon}>
        <path d="M4 7l5 4 4-3 7 5" />
        <path d="M3 18h18" />
      </svg>
    ),
  },
  {
    title: "Meet Vee, your guide",
    body: "Ask Vee to find a market, explain a price or check a floor. It drafts the ticket in plain words; only your wallet can sign.",
    href: "/about",
    cta: "How it works",
    glyph: (
      <svg viewBox="0 0 24 24" {...icon}>
        <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" />
        <path d="M18 16l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" />
      </svg>
    ),
  },
];

/** Each row eases in once as it reaches the reader. */
export function Features() {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const rows = list.current?.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!rows?.length) return;
    const io = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.setAttribute("data-shown", "");
          io.unobserve(e.target);
        }),
      { rootMargin: "0px 0px -12% 0px" },
    );
    rows.forEach((r) => io.observe(r));
    return () => io.disconnect();
  }, []);

  return (
    <section className={styles.chapter} aria-labelledby="features-title">
      <div className={styles.head}>
        <p className={styles.kicker}>What you can do</p>
        <h2 id="features-title" className={styles.title}>
          Make the call.
          <br />
          Velora handles the rest.
        </h2>
        <p className={styles.body}>Sign in with Google or email and Velora creates your Solana wallet. Fund it with USDC and every trade settles there.</p>
      </div>
      <div ref={list} className={styles.features}>
        {features.map((f) => (
          <div key={f.title} className={`${styles.feature} ${styles.reveal}`} data-reveal>
            <span className={styles.featureIcon} aria-hidden="true">
              {f.glyph}
            </span>
            <div>
              <h3>{f.title}</h3>
              <p>{f.body}</p>
            </div>
            <Link href={f.href}>{f.cta} →</Link>
          </div>
        ))}
      </div>
    </section>
  );
}
