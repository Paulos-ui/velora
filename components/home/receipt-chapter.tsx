"use client";

import { useLayoutEffect, useRef } from "react";
import { gsap } from "@/components/landing/smooth-scroll";
import { useFloors, usd, utcTime } from "./data";
import styles from "./home.module.css";

/**
 * The settlement receipt unfolds panel by panel as you scroll. When PREDICT has a settled
 * floor, its real numbers fill the receipt; otherwise the receipt shows its format, labelled so.
 */
export function ReceiptChapter() {
  const floors = useFloors();
  const stage = useRef<HTMLDivElement>(null);
  const settled = floors?.ok ? (floors.value.find((f) => f.status !== "Open" && f.evidence && f.strike) ?? null) : null;
  const agree = settled?.evidence && settled.onChainWinner ? (settled.evidence.conditionMet ? "yes" : "no") === settled.onChainWinner : null;

  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = gsap.context(() => {
      const tl = gsap.timeline({ scrollTrigger: { trigger: stage.current, start: "top 70%", end: "bottom 75%", scrub: 0.6 } });
      // A folded panel stays invisible until it has turned past edge-on, so the back of the stack
      // never shows through the front.
      for (const n of ["2", "3"]) {
        const el = `[data-fold="${n}"]`;
        tl.fromTo(el, { rotateX: -178 }, { rotateX: 0, ease: "power2.inOut" }).fromTo(el, { opacity: 0 }, { opacity: 1, ease: "expo.in" }, "<");
      }
    }, stage);
    return () => ctx.revert();
  }, []);

  return (
    <section className={`${styles.chapter} ${styles.dark}`} aria-labelledby="receipt-title">
      <div className={styles.head}>
        <p className={styles.kicker}>Settlement</p>
        <h2 id="receipt-title" className={styles.title}>
          Every floor ends with a receipt.
        </h2>
        <p className={styles.body}>
          When a floor expires, Velora reads CoinGecko&apos;s price at expiry and sets it beside the result PREDICT recorded on Solana. You can
          check the number that paid you, or didn&apos;t. <a href="https://www.coingecko.com/" target="_blank" rel="noreferrer">Price data by CoinGecko</a>.
        </p>
      </div>

      <div ref={stage} className={styles.receiptStage}>
        <div className={styles.panel} data-fold="1">
          <div className={styles.receiptHead}>
            <span>VELORA · SETTLEMENT</span>
            <span>{settled ? utcTime(settled.endAt) : "FORMAT"}</span>
          </div>
          <p className={styles.receiptName}>{settled ? settled.name : "SOL below the floor by expiry"}</p>
          <div className={styles.receiptRow}>
            <span>Market</span>
            <b>PREDICT pm-AMM</b>
          </div>

          <div className={styles.panel} data-fold="2">
            <div className={styles.receiptRow}>
              <span>Strike</span>
              <b className="num">{settled?.strike ? usd(settled.strike) : "set at open"}</b>
            </div>
            <div className={styles.receiptRow}>
              <span>CoinGecko at expiry</span>
              <b className="num">{settled?.evidence ? usd(settled.evidence.price) : "read at expiry"}</b>
            </div>
            <div className={styles.receiptRow}>
              <span>Condition</span>
              <b>{settled?.evidence ? (settled.evidence.conditionMet ? "Met → YES" : "Not met → NO") : "met or not"}</b>
            </div>

            <div className={`${styles.panel} ${styles.panelLast}`} data-fold="3">
              <div className={styles.receiptRow}>
                <span>On-chain result</span>
                <b>{settled ? (settled.onChainWinner?.toUpperCase() ?? settled.status) : "from Solana"}</b>
              </div>
              {agree != null ? (
                <p className={styles.verdict} data-agree={agree}>
                  {agree ? "CoinGecko evidence agrees with the on-chain result" : "CoinGecko evidence disagrees with the on-chain result"}
                </p>
              ) : (
                <p className={styles.verdict}>Velora flags any disagreement between the two.</p>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
