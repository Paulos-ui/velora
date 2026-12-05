"use client";

import { useState } from "react";
import styles from "./home.module.css";

type State = { kind: "idle" | "sending" | "done" | "error"; message?: string };

/** Footer email sign-up. Posts to /api/subscribe; nothing is stored in the browser. */
export function Subscribe() {
  const [state, setState] = useState<State>({ kind: "idle" });

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState({ kind: "sending" });
    try {
      const response = await fetch("/api/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: form.get("email"), company: form.get("company") || undefined }),
      });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(data.error ?? "Couldn't save that right now.");
      setState({ kind: "done", message: "You're on the list. Watch your inbox." });
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "Couldn't save that right now." });
    }
  }

  return (
    <form className={styles.subscribe} onSubmit={submit} noValidate={false}>
      <div className={styles.subscribeRow}>
        <label htmlFor="subscribe-email" className="sr-only">
          Email address
        </label>
        <input
          id="subscribe-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder="Email address"
          disabled={state.kind === "sending" || state.kind === "done"}
        />
        <input name="company" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap} />
        <button type="submit" aria-label="Subscribe" disabled={state.kind === "sending" || state.kind === "done"}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      <p role="status" aria-live="polite" data-tone={state.kind}>
        {state.message ?? "Updates, new markets and early access. Straight to your inbox."}
      </p>
    </form>
  );
}
