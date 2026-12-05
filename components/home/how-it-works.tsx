"use client";

import { useEffect, useMemo, useRef } from "react";
import { MarketPicture } from "@/components/board/market-card";
import { useLandingBoard } from "@/components/landing/board-context";
import { appUrl } from "@/lib/app-url";
import { cents } from "@/lib/board/format";
import { categoryLabel } from "@/lib/board/types";
import { railMarkets } from "./hero";
import styles from "./home.module.css";

const STAKE = 25;

/** Marks the element once it scrolls into view so CSS can play its entrance. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) {
          el.dataset.shown = "";
          io.disconnect();
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

/** Three panels, one per step: find a market, read one ticket, sign with your own wallet. */
export function HowItWorks() {
  const { rows } = useLandingBoard();
  // Prefer open questions (15–85¢) so the example ticket reads like a real decision.
  const markets = useMemo(() => {
    const all = railMarkets(rows);
    const open = all.filter((m) => m.yes != null && m.yes >= 0.15 && m.yes <= 0.85);
    return (open.length >= 4 ? open : all).slice(0, 4);
  }, [rows]);
  const pick = markets[0];
  const price = pick?.yes ?? null;
  const shares = price ? STAKE / price : null;
  const grid = useReveal<HTMLDivElement>();

  return (
    <section id="how" className={styles.how} aria-labelledby="how-title">
      <h2 id="how-title" className={styles.howTitle}>
        Clear prices. One ticket.
        <br />
        Your signature.
      </h2>

      <div ref={grid} className={styles.panels}>
        <article className={styles.panel3}>
          <div className={styles.panelArt}>
            <div className={styles.miniList}>
              {markets.length ? (
                markets.map((m) => (
                  <div key={`${m.venue}:${m.id}`} className={styles.miniRow}>
                    <MarketPicture row={m} className={styles.miniPic} />
                    <span className={styles.miniText}>
                      <b>{m.eventTitle}</b>
                      <i>{categoryLabel[m.category]}</i>
                    </span>
                    <span className={styles.miniOdds}>
                      <b className="num">{cents(m.yes)}</b>
                      <span className={styles.meter} aria-hidden="true">
                        <i style={{ width: `${Math.round((m.yes ?? 0) * 100)}%` }} />
                      </span>
                    </span>
                  </div>
                ))
              ) : (
                <p className={styles.state}>{rows.length ? "Loading markets…" : "The first Velora markets open soon."}</p>
              )}
            </div>
          </div>
          <div className={styles.panelCopy}>
            <span className={styles.step}>01</span>
            <h3>Find a market</h3>
            <p>Clear questions across crypto, sports, politics, tech and more, each with a stated way it resolves. A YES price of 40¢ means the market puts the chance at about 40%.</p>
          </div>
        </article>

        <article className={styles.panel3}>
          <div className={`${styles.panelArt} ${styles.flowArt}`}>
            <div className={styles.flowCard}>
              <div className={styles.flowHead}>
                {pick && <MarketPicture row={pick} className={styles.miniPic} />}
                <span className={styles.miniText}>
                  <b>{pick?.eventTitle ?? "Pick any market"}</b>
                  <i>Buy YES{price ? ` at ${cents(price)}` : ""}</i>
                </span>
              </div>
              <div className={styles.flowPills}>
                <span className="num">${STAKE.toFixed(2)} USDC</span>
                <span className={styles.flowArrow} aria-hidden="true">
                  →
                </span>
                <span className="num">{shares ? `${shares.toFixed(1)} shares` : "-- shares"}</span>
              </div>
            </div>
            <div className={styles.flowCard}>
              <div className={styles.flowHead}>
                <span className={styles.flowIcon} aria-hidden="true">
                  ✓
                </span>
                <span className={styles.miniText}>
                  <b>Your wallet signs</b>
                  <i>Nothing moves until you approve</i>
                </span>
              </div>
              <div className={styles.flowPills}>
                <span className="num">Pays {shares ? `$${shares.toFixed(2)}` : "$1 a share"} if YES</span>
                <span>Fees shown first</span>
              </div>
            </div>
            <p className={styles.flowNote}>Example ticket at the live price</p>
          </div>
          <div className={styles.panelCopy}>
            <span className={styles.step}>02</span>
            <h3>Read one ticket</h3>
            <p>Stake, shares, payout and fees on one screen. Each share pays $1 if the market resolves YES, and nothing if it doesn&apos;t.</p>
          </div>
        </article>

        <article className={styles.panel3}>
          <div className={styles.panelArt}>
            <a href={appUrl()} className={styles.signCard}>
              <b>Sign in to Velora</b>
              <i>Your wallet, your keys, your trades.</i>
              <span className={styles.signOpt}>
                <span className={styles.signDot} aria-hidden="true">
                  G
                </span>
                Google
              </span>
              <span className={styles.signOpt}>
                <span className={styles.signDot} aria-hidden="true">
                  @
                </span>
                Email
              </span>
              <span className={styles.signOpt}>
                <span className={styles.signDot} aria-hidden="true">
                  ◎
                </span>
                Solana wallet
              </span>
              <span className={styles.signFoot}>
                Built on
                {/* eslint-disable-next-line @next/next/no-img-element -- official Solana lock-up */}
                <img src="/partners/solana.svg" alt="Solana" />
              </span>
            </a>
          </div>
          <div className={styles.panelCopy}>
            <span className={styles.step}>03</span>
            <h3>Sign with your own wallet</h3>
            <p>Sign in with Google or email and Privy creates a Solana wallet only you control. Or connect the wallet you already use.</p>
          </div>
        </article>
      </div>
    </section>
  );
}
