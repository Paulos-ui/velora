import { LandingNav } from "./landing-nav";
import styles from "@/app/blog/blog.module.css";

export type Section = [heading: string, paragraphs: string[]];

/** Plain long-form page for policies, sharing the blog's reading layout. */
export function LegalPage({ title, updated, sections }: { title: string; updated: string; sections: Section[] }) {
  return (
    <div className={styles.page}>
      <LandingNav />
      <main id="main" className={styles.wrap}>
        <p className={styles.kicker}>Legal</p>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.meta}>Last updated {updated}</p>
        <article className={styles.article}>
          {sections.map(([heading, paragraphs]) => (
            <section key={heading} className={styles.legalSection}>
              <h2>{heading}</h2>
              {paragraphs.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </section>
          ))}
        </article>
      </main>
    </div>
  );
}
