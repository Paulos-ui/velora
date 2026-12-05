"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { VeeAvatar } from "./vee-avatar";
import styles from "./vee.module.css";

type Trace = { name: string; ok: boolean; ms: number; summary: string };
type Ticket =
  | { kind: "predict"; href: string; title: string; side: string; amount: number }
  | { kind: "perps"; href: string; asset: string; side: string; collateral: number; leverage: number };
type Turn = { role: "user" | "assistant"; content: string; trace?: Trace[]; ticket?: Ticket | null; error?: boolean };

const starters = ["What markets are open right now?", "How does a YES price work?", "How has SOL moved this week?", "Is a SOL floor cheap today?"];

const toolNames: Record<string, string> = {
  search_markets: "Searched markets",
  get_price: "Checked the price",
  get_candles: "Read the chart",
  quote_floors: "Checked floors",
  get_perp_positions: "Read your positions",
  token_safety: "Checked the token",
  prepare_ticket: "Drafted a ticket",
};

function Dock({ getToken }: { getToken: () => Promise<string | null> }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const log = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: "smooth" });
  }, [turns, busy]);

  async function ask(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const next = [...turns, { role: "user" as const, content: question }];
    setTurns(next);
    setDraft("");
    setBusy(true);
    try {
      const token = await getToken();
      const response = await fetch("/api/vee", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ messages: next.filter((t) => !t.error).map(({ role, content }) => ({ role, content })) }),
      });
      const body = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(body.error ?? "I couldn't answer that just now. Try again in a moment.");
      setTurns((t) => [...t, { role: "assistant", content: body.answer, trace: body.trace, ticket: body.ticket }]);
    } catch (error) {
      setTurns((t) => [...t, { role: "assistant", content: error instanceof Error ? error.message : "I couldn't answer that just now.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className={styles.launcher}
        aria-expanded={open}
        aria-controls="vee"
        aria-label={open ? "Close Vee" : "Chat with Vee, Velora's assistant"}
        onClick={() => setOpen((o) => !o)}
      >
        <VeeAvatar size={44} className={styles.face} />
        {!open && (
          <span className={styles.hello} aria-hidden="true">
            Hi, I&apos;m Vee
          </span>
        )}
      </button>
      {open && (
        <section id="vee" role="dialog" aria-modal="false" aria-label="Vee, Velora's assistant" className={styles.sheet}>
          <header className={styles.head}>
            <VeeAvatar size={36} className={styles.face} />
            <p>
              <b>Vee</b>
              <span>
                <i className={styles.online} aria-hidden="true" /> Reads live data · never signs for you
              </span>
            </p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Close Vee">
              ✕
            </button>
          </header>
          <div ref={log} className={styles.log} aria-live="polite">
            <div className={styles.turn} data-role="assistant">
              <p>
                Hi, I&apos;m Vee. I can find markets, explain how a trade works, check prices and draft a ticket for you to sign. What are you
                curious about?
              </p>
            </div>
            {turns.length === 0 && (
              <div className={styles.starters}>
                {starters.map((s) => (
                  <button key={s} type="button" onClick={() => ask(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            {turns.map((t, i) => (
              <div key={i} className={styles.turn} data-role={t.role} data-error={t.error || undefined}>
                {t.trace && t.trace.length > 0 && (
                  <ul className={styles.trace} aria-label="What Vee checked">
                    {t.trace.map((x, j) => (
                      <li key={j} data-ok={x.ok}>
                        {x.ok ? "✓" : "✕"} {toolNames[x.name] ?? x.name.replace(/_/g, " ")}
                      </li>
                    ))}
                  </ul>
                )}
                <p>{t.content}</p>
                {t.ticket && (
                  <Link href={t.ticket.href} className={styles.ticket} onClick={() => setOpen(false)}>
                    <span>Ticket ready for you</span>
                    <b>
                      {t.ticket.kind === "predict"
                        ? `${t.ticket.side.toUpperCase()} · $${t.ticket.amount} · ${t.ticket.title}`
                        : `${t.ticket.side.toUpperCase()} ${t.ticket.asset} · $${t.ticket.collateral} at ${t.ticket.leverage}×`}
                    </b>
                    <i>Review the live price and sign →</i>
                  </Link>
                )}
              </div>
            ))}
            {busy && (
              <div className={styles.typing} role="status" aria-label="Vee is thinking">
                <i />
                <i />
                <i />
              </div>
            )}
          </div>
          <form
            className={styles.form}
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <textarea
              ref={input}
              rows={1}
              value={draft}
              maxLength={2000}
              placeholder="Message Vee"
              aria-label="Message Vee"
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  ask(draft);
                }
              }}
            />
            <button type="submit" disabled={busy || !draft.trim()} aria-label="Send">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12h14M13 6l6 6-6 6" />
              </svg>
            </button>
          </form>
        </section>
      )}
    </>
  );
}

function PrivyDock() {
  const { getAccessToken, authenticated } = usePrivy();
  return <Dock getToken={() => (authenticated ? getAccessToken() : Promise.resolve(null))} />;
}

/** Vee floats on every page. Uses the Privy session when sign-in is configured. */
export function VeeDock() {
  return process.env.NEXT_PUBLIC_PRIVY_APP_ID ? <PrivyDock /> : <Dock getToken={() => Promise.resolve(null)} />;
}
