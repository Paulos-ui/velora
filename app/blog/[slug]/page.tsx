import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { LandingNav } from "@/components/home/landing-nav";
import { findPost, postDate, posts } from "@/lib/blog";
import styles from "../blog.module.css";

type Params = { slug: string };

export const generateStaticParams = () => posts.map((p) => ({ slug: p.slug }));
export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const post = findPost((await params).slug);
  return post ? { title: post.title, description: post.summary } : {};
}

export default async function BlogPost({ params }: { params: Promise<Params> }) {
  const post = findPost((await params).slug);
  if (!post) notFound();
  return (
    <div className={styles.page}>
      <LandingNav />
      <main id="main" className={styles.wrap}>
        <Link href="/blog" className={styles.back}>
          ← All posts
        </Link>
        <h1 className={styles.title}>{post.title}</h1>
        <p className={styles.meta}>
          <time dateTime={post.date}>{postDate(post.date)}</time> · Velora team
        </p>
        <article className={styles.article}>
          {post.body.map((para, i) => (
            <p key={i}>{para}</p>
          ))}
        </article>
      </main>
    </div>
  );
}
