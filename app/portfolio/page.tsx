import type { Metadata } from "next";
import { Nav } from "@/components/site/nav";
import { PortfolioView } from "@/components/portfolio/portfolio-view";
import styles from "@/components/portfolio/portfolio.module.css";

export const metadata: Metadata = { title: "Portfolio" };

export default function PortfolioPage() {
  return (
    <>
      <Nav />
      <main id="main" className={styles.page}>
        <h1 className={styles.title}>Your book</h1>
        <PortfolioView />
      </main>
    </>
  );
}
