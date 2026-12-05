import type { Metadata } from "next";
import Link from "next/link";
import { LandingNav } from "@/components/home/landing-nav";
import { postDate, posts } from "@/lib/blog";
import styles from "./blog.module.css";

export const metadata: Metadata = { title: "Blog", description: "Product notes from the Velora team." };

export default function BlogIndex() {
  return (
    <div className={styles.page}>
      <LandingNav />
      <main id="main" className={styles.wrap}>
        <p className={styles.kicker}>Blog</p>
        <h1 className={styles.title}>Notes from the Velora team</h1>
        <p className={styles.lede}>How the product works, why we built it the way we did, and what changes as we ship.</p>
        <div className={styles.list}>
          {posts.map((p) => (
            <Link key={p.slug} href={`/blog/${p.slug}`} className={styles.item}>
              <time dateTime={p.date}>{postDate(p.date)}</time>
              <h2>{p.title}</h2>
              <p>{p.summary}</p>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
