import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/site/nav";
import { CategoryBadge } from "@/components/board/board-row";
import { MarketDesk } from "@/components/trade/market-desk";
import { MarketPicture } from "@/components/board/market-card";
import { loadBoard } from "@/services/board";
import { cents, departs, marketHref } from "@/lib/board/format";
import { categoryLabel, venues, type BoardRow, type Venue } from "@/lib/board/types";
import styles from "./market.module.css";

type Params = { venue: string; id: string };

async function findRow({ venue, id }: Params) {
  if (!venues.includes(venue as Venue)) return { row: null, board: null };
  const board = await loadBoard();
  const key = decodeURIComponent(id);
  return { row: board.rows.find((r) => r.venue === venue && r.id === key) ?? null, board };
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { row } = await findRow(await params);
  return { title: row ? row.eventTitle : "Market" };
}

export default async function MarketPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ side?: string; amount?: string }>;
}) {
  const [{ row, board }, query] = await Promise.all([params.then(findRow), searchParams]);
  const initialSide = query.side === "no" ? "no" : "yes";
  const initialAmount = query.amount && /^\d{1,4}(\.\d{1,2})?$/.test(query.amount) ? query.amount : undefined;
  if (!row || !board) notFound();
  const yes = row.yes ?? null;
  const related = board.rows
    .filter((r: BoardRow) => r.category === row.category && !(r.venue === row.venue && r.id === row.id))
    .slice(0, 6);

  return (
    <>
      <Nav />
      <main id="main" className={styles.page}>
        <Link href="/markets" className={styles.back}>
          ← All markets
        </Link>
        <article className={styles.read}>
          <div className={styles.hero}>
            <MarketPicture row={row} className={styles.heroImg} />
          </div>
          <div className={styles.meta}>
            <CategoryBadge category={row.category} />
            <span className="num">Departs {departs(row.closesAt)}</span>
          </div>
          <div>
            <h1 className={styles.title}>{row.eventTitle}</h1>
            {row.label && <p className={styles.outcome}>{row.label}</p>}
          </div>
          <dl className={styles.prices}>
            <div className={styles.price} data-side="yes">
              <dt>YES</dt>
              <dd className="num">{cents(row.yes)}</dd>
            </div>
            <div className={styles.price} data-side="no">
              <dt>NO</dt>
              <dd className="num">{cents(row.no)}</dd>
            </div>
          </dl>
          {yes != null && (
            <div className={styles.split} role="img" aria-label={`Market implies ${Math.round(yes * 100)}% chance of YES`}>
              <span style={{ width: `${yes * 100}%` }} />
              <span style={{ flex: 1 }} />
            </div>
          )}
          <dl className={styles.facts}>
            <div>
              <dt>Category</dt>
              <dd>{categoryLabel[row.category]}</dd>
            </div>
            <div>
              <dt>Closes</dt>
              <dd className="num">{row.closesAt ? new Date(row.closesAt).toUTCString().slice(5, 22) + " UTC" : "Open-ended"}</dd>
            </div>
            <div>
              <dt>Resolves by</dt>
              <dd>{row.resolutionSource ?? (row.byVelora ? "Stated by Velora at close" : "The market's creator, on-chain")}</dd>
            </div>
            <div>
              <dt>Board read</dt>
              <dd className="num">{new Date(board.observedAt).toISOString().slice(11, 19)} UTC</dd>
            </div>
          </dl>
          {row.description && <p className={styles.explain}>{row.description}</p>}
          <p className={styles.explain}>
            <strong>How this market works.</strong> Each YES or NO share pays $1 USDC if it wins, and your own wallet signs every trade.{" "}
            {row.venue === "dflow" ? (
              <>
                This is a Kalshi market, tokenised on Solana by DFlow: you buy outcome tokens with USDC and they settle on Solana when
                Kalshi resolves the question. Buying needs a one-time DFlow Proof identity check.{" "}
                <a href={row.url} target="_blank" rel="noreferrer">
                  See the market on Kalshi
                </a>
                .
              </>
            ) : (
              <>
                {row.byVelora ? "Velora created this market" : "This market was created by another builder"} on the PREDICT pm-AMM on Solana:
                you buy shares from the curve and the creator resolves it at close, recorded on-chain.{" "}
                <a href={row.url} target="_blank" rel="noreferrer">
                  View the market on Solscan
                </a>
                .
              </>
            )}
          </p>
        </article>
        <aside className={styles.desk} aria-label="Trade">
          <MarketDesk row={row} initialSide={initialSide} initialAmount={initialAmount} />
        </aside>
        {related.length > 0 && (
          <section className={styles.related} aria-labelledby="related-title">
            <h2 id="related-title">More in {categoryLabel[row.category]}</h2>
            <div className={styles.relatedList}>
              {related.map((r) => (
                <Link key={`${r.venue}:${r.id}`} href={marketHref(r)} className={styles.relatedItem}>
                  <p>{r.label ? `${r.eventTitle} · ${r.label}` : r.eventTitle}</p>
                  <span className={styles.relatedPrice}>
                    <span className="num">YES {cents(r.yes)}</span>
                    <span>{categoryLabel[r.category]}</span>
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>
    </>
  );
}
