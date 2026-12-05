import { NextResponse } from "next/server";
import { loadBoard } from "@/services/board";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const board = await loadBoard();
    return NextResponse.json(board, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Board failed", error instanceof Error ? error.message : error);
    return NextResponse.json({ error: "The board is temporarily unavailable." }, { status: 503 });
  }
}
