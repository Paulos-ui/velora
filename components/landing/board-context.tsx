"use client";

import { createContext, useContext, useMemo } from "react";
import { useBoard } from "@/components/board/live-board";
import type { Board, BoardRow } from "@/lib/board/types";

type Value = { board: Board | null; rows: BoardRow[]; error: string | null };
const Ctx = createContext<Value>({ board: null, rows: [], error: null });

/** One board poll shared by every landing chapter. */
export function LandingBoardProvider({ children }: { children: React.ReactNode }) {
  const { board, error } = useBoard(10_000);
  const rows = useMemo(() => board?.rows ?? [], [board]);
  return <Ctx.Provider value={{ board, rows, error }}>{children}</Ctx.Provider>;
}

export const useLandingBoard = () => useContext(Ctx);
