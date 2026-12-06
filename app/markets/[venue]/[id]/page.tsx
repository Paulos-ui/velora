import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Nav } from "@/components/site/nav";
import { MarketDesk } from "@/components/trade/market-desk";
import { MarketPicture } from "@/components/board/market-card";
import { MarketPriceChart, RecentTrades } from "@/components/markets/market-activity";
import { predictRow } from "@/integrations/venues/predict";
import { loadBoard } from "@/services/board";
import { cents, departs, marketHref } from "@/lib/board/format";
import { categoryLabel, venues, type BoardRow, type Venue } from "@/lib/board/types";
import styles from "./market.module.css";

type Params = { venue: string; id: string };

/** Board first (open markets); PREDICT markets that left the board (closed or resolved) are read directly. */
async function findRow({ venue, id }: Params) {
  if (!venues.includes(venue as Venue)) return { row: null, board: null };
  const board = await loadBoard();
  const key = decodeURIComponent(id);
  let row = board.rows.find((r) => r.venue === venue && r.id === key) ?? null;
  if (!row && venue === "predict" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(key)) row = await predictRow(key).catch(() => null);
  return { row, board };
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
  const chance = yes == null ? null : Math.round(yes * 100);
  const resolved = row.status === "Resolved";
  const closed = !resolved && row.status === "Awaiting resolution";
  const related = board.rows
    .filter((r: BoardRow) => r.category === row.category && !(r.venue === row.venue && r.id === row.id))
    .slice(0, 4);

  return (
    <>
      <Nav />
      <main id="main" className={styles.page}>
        <Link href="/markets" className={styles.back}>
          ← All markets
        </Link>

        <article className={styles.read}>
          <header className={styles.head}>
            <span className={styles.thumb}>
              <MarketPicture row={row} className={styles.thumbImg} />
            </span>
            <div className={styles.headText}>
              <div className={styles.tags}>
                <span className={styles.chip}>{categoryLabel[row.category]}</span>
                {row.byVelora && <span className={styles.chip} data-own>By Velora</span>}
                <span className={styles.status} data-state={resolved ? "resolved" : closed ? "closed" : "open"}>
                  {resolved ? `Resolved ${row.winner === "yes" ? "Yes" : row.winner === "no" ? "No" : ""}` : closed ? "Awaiting result" : `Closes ${departs(row.closesAt)}`}
                </span>
              </div>
              <h1 className={styles.title}>{row.label ? `${row.eventTitle} · ${row.label}` : row.eventTitle}</h1>
            </div>
          </header>

          <div className={styles.odds}>
            <div className={styles.chance}>
              <b className="num" data-tone={chance != null && chance < 50 ? "no" : "yes"}>
                {chance != null ? `${chance}%` : "--"}
              </b>
              <span>{resolved ? "final" : "chance of Yes"}</span>
            </div>
            <dl className={styles.prices}>
              <div data-side="yes">
                <dt>Yes</dt>
                <dd className="num">{cents(row.yes)}</dd>
              </div>
              <div data-side="no">
                <dt>No</dt>
                <dd className="num">{cents(row.no)}</dd>
              </div>
            </dl>
          </div>

          {row.venue === "predict" && <MarketPriceChart market={row.id} yes={resolved ? null : yes} />}

          <section className={styles.about} aria-labelledby="about-title">
            <h2 id="about-title">About this market</h2>
            {row.description && <p>{row.description}</p>}
            <dl className={styles.facts}>
              <div>
                <dt>Closes</dt>
                <dd className="num">{row.closesAt ? new Date(row.closesAt).toUTCString().slice(5, 22) + " UTC" : "Open-ended"}</dd>
              </div>
              <div>
                <dt>Resolves by</dt>
                <dd>{row.resolutionSource ?? (row.byVelora ? "Stated by Velora at close" : "The market's creator, on-chain")}</dd>
              </div>
              <div>
                <dt>Pays</dt>
                <dd>$1 USDC per winning share</dd>
              </div>
              <div>
                <dt>Venue</dt>
                <dd>{row.venue === "dflow" ? "Kalshi via DFlow" : "PREDICT pm-AMM, Solana"}</dd>
              </div>
            </dl>
            <p className={styles.fine}>
              {row.venue === "dflow" ? (
                <>
                  A Kalshi market tokenised on Solana by DFlow. Buying needs a one-time DFlow Proof identity check.{" "}
                  <a href={row.url} target="_blank" rel="noreferrer">
                    See it on Kalshi
                  </a>
                </>
              ) : (
                <>
                  {row.byVelora ? "Velora created this market" : "Another builder created this market"} on the PREDICT pm-AMM. Your wallet signs every
                  trade, and the result is recorded on-chain.{" "}
                  <a href={row.url} target="_blank" rel="noreferrer">
                    View on Solscan
                  </a>
                </>
              )}
            </p>
          </section>

          {row.venue === "predict" && <RecentTrades market={row.id} />}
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
                    <span className="num">Yes {cents(r.yes)}</span>
                    <span className="num">No {cents(r.no)}</span>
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
