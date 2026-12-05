"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { BoardRowView } from "./board-row";
import { categories, categoryLabel, type Board, type BoardRow, type Category } from "@/lib/board/types";
import { marketHref, rowKey } from "@/lib/board/format";
import { MarketCard } from "./market-card";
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
  const [mode, setMode] = useState(view);

  const rows = useMemo(() => {
    const list = (board?.rows ?? []).filter((r) => category === "all" || r.category === category);
    return limit ? list.slice(0, limit) : list;
  }, [board, category, limit]);

  return (
    <div className={styles.board}>
      {showFilters && (
        <div className={styles.filters} role="toolbar" aria-label="Filter the board">
          {(["all", ...categories] as const).map((c) => (
            <button key={c} type="button" className={styles.filter} aria-pressed={category === c} onClick={() => setCategory(c)}>
              {c === "all" ? "All" : categoryLabel[c]}
            </button>
          ))}
          <span className={gallery.toggle} role="group" aria-label="Layout">
            <button type="button" aria-pressed={mode === "gallery"} onClick={() => setMode("gallery")}>
              Gallery
            </button>
            <button type="button" aria-pressed={mode === "board"} onClick={() => setMode("board")}>
              Board
            </button>
          </span>
        </div>
      )}
      {mode === "gallery" && rows.length > 0 ? (
        <ol className={gallery.grid}>
          {rows.map((row) => (
            <MarketCard key={rowKey(row)} row={row} now={now} onOpen={open} />
          ))}
        </ol>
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
          {error ? `Board unavailable: ${error}` : board ? (board.rows.length ? "No markets in this category yet." : "The first Velora markets open soon.") : "Loading markets…"}
        </p>
      )}
      </>
      )}
    </div>
  );
}
