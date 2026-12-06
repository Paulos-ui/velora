"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BoardRowView } from "./board-row";
import { categories, categoryLabel, type Board, type BoardRow, type Category } from "@/lib/board/types";
import { marketHref, rowKey } from "@/lib/board/format";
import { MarketCard } from "./market-card";
import { AdminCta } from "@/components/admin/admin-cta";
import gallery from "./gallery.module.css";
import styles from "./board.module.css";

type State = { board: Board | null; error: string | null };

/** Polls Velora's live markets. */
export function useBoard(intervalMs = 10_000, initial?: Board | null) {
  const [state, setState] = useState<State>({ board: initial ?? null, error: null });
  useEffect(() => {
    if (intervalMs <= 0) return;
    let alive = true;
    let timer: number | undefined;
    const load = async () => {
      try {
        const response = await fetch("/api/board", { cache: "no-store" });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? "Board unavailable");
        const board = (await response.json()) as Board;
        if (alive) setState({ board, error: null });
      } catch (error) {
        if (alive) setState((s) => ({ board: s.board, error: error instanceof Error ? error.message : "Board unavailable" }));
      } finally {
        if (alive && document.visibilityState !== "hidden") timer = window.setTimeout(load, intervalMs);
      }
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        clearTimeout(timer);
        load();
      }
    };
    load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return state;
}

export function useNow(everyMs = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(id);
  }, [everyMs]);
  return now;
}


export function LiveBoard({
  limit,
  showFilters = true,
  onOpen,
  initial,
  source,
  view = "board",
}: {
  /** "gallery" shows picture cards; "board" the split-flap rows. Users can switch when filters show. */
  view?: "board" | "gallery";
  limit?: number;
  showFilters?: boolean;
  onOpen?: (row: BoardRow) => void;
  initial?: Board | null;
  /** Pre-fetched board (landing page shares one feed). When set, this component does not poll. */
  source?: { board: Board | null; error: string | null };
}) {
  const router = useRouter();
  const open = onOpen ?? ((row: BoardRow) => router.push(marketHref(row)));
  const own = useBoard(source ? 0 : 10_000, initial);
  const { board, error } = source ?? own;
  const now = useNow();
  const [category, setCategory] = useState<Category | "all">("all");
  const [origin, setOrigin] = useState<"all" | "velora" | "kalshi" | "chain">("all");
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(48);
  const [mode, setMode] = useState(view);

  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (board?.rows ?? []).filter(
      (r) =>
        (category === "all" || r.category === category) &&
        (origin === "all" ||
          (origin === "velora" && r.byVelora) ||
          (origin === "kalshi" && r.venue === "dflow") ||
          (origin === "chain" && r.venue === "predict" && !r.byVelora)) &&
        (!q || `${r.eventTitle} ${r.label ?? ""}`.toLowerCase().includes(q)),
    );
  }, [board, category, origin, query]);
  const rows = matching.slice(0, limit ?? shown);
  const origins = useMemo(() => {
    const all = board?.rows ?? [];
    return [
      ["all", "All"],
      ...(all.some((r) => r.byVelora) ? [["velora", "By Velora"]] : []),
      ...(all.some((r) => r.venue === "dflow") ? [["kalshi", "Kalshi"]] : []),
      ...(all.some((r) => r.venue === "predict" && !r.byVelora) ? [["chain", "On-chain"]] : []),
    ] as [typeof origin, string][];
  }, [board]);

  const empty = error ? `Markets can't be reached right now: ${error}` : board ? (board.rows.length ? "No markets match. Try another category or search." : "The first Velora markets open soon.") : "Loading markets…";

  return (
    <div className={styles.board}>
      {showFilters && (
        <div className={gallery.tools}>
          <div className={gallery.pills} role="toolbar" aria-label="Filter by category">
            {(["all", ...categories] as const).map((c) => (
              <button key={c} type="button" className={gallery.pill} aria-pressed={category === c} onClick={() => setCategory(c)}>
                {c === "all" ? "All" : categoryLabel[c]}
              </button>
            ))}
          </div>
          <div className={gallery.right}>
            <input
              type="search"
              className={gallery.search}
              placeholder="Search"
              aria-label="Search markets"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {origins.length > 2 && (
              <span className={gallery.toggle} role="group" aria-label="Source">
                {origins.map(([key, label]) => (
                  <button key={key} type="button" aria-pressed={origin === key} onClick={() => setOrigin(key)}>
                    {label}
                  </button>
                ))}
              </span>
            )}
            <span className={gallery.icons} role="group" aria-label="Layout">
              <button type="button" aria-pressed={mode === "gallery"} aria-label="Cards" onClick={() => setMode("gallery")}>
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  <rect x="3" y="3" width="6" height="6" rx="1.5" />
                  <rect x="11" y="3" width="6" height="6" rx="1.5" />
                  <rect x="3" y="11" width="6" height="6" rx="1.5" />
                  <rect x="11" y="11" width="6" height="6" rx="1.5" />
                </svg>
              </button>
              <button type="button" aria-pressed={mode === "board"} aria-label="List" onClick={() => setMode("board")}>
                <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                  <rect x="3" y="3.5" width="14" height="5" rx="1.5" />
                  <rect x="3" y="11.5" width="14" height="5" rx="1.5" />
                </svg>
              </button>
            </span>
          </div>
        </div>
      )}
      {mode === "gallery" ? (
        rows.length > 0 ? (
          <>
            <ol className={gallery.grid}>
              {rows.map((row) => (
                <MarketCard key={rowKey(row)} row={row} now={now} />
              ))}
            </ol>
            {!limit && matching.length > rows.length && (
              <button type="button" className={gallery.more} onClick={() => setShown((n) => n + 48)}>
                Show more markets
              </button>
            )}
          </>
        ) : (
          <p className={gallery.empty} role="status">
            {empty}
            {board && board.rows.length === 0 && <AdminCta />}
          </p>
        )
      ) : (
        <>
          <div className={styles.head} aria-hidden="true">
            <span>Category</span>
            <span>Event</span>
            <span>Yes</span>
            <span>No</span>
            <span style={{ justifySelf: "end" }}>Closes</span>
          </div>
          {rows.length > 0 ? (
            <ol className={styles.list} aria-live="off">
              {rows.map((row, i) => (
                <BoardRowView key={rowKey(row)} row={row} index={i} now={now} onOpen={open} />
              ))}
            </ol>
          ) : (
            <p className={styles.empty} role="status">
              {empty}
              {board && board.rows.length === 0 && <AdminCta />}
            </p>
          )}
        </>
      )}
    </div>
  );
}
