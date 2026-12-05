"use client";

import { useLayoutEffect, useRef } from "react";
import { gsap } from "./smooth-scroll";
import { aboutChapters } from "@/lib/about";
import styles from "./landing.module.css";

/**
 * About Velora as a journey: one board row "departs" and travels down the rail as you read.
 * The row's position is your reading progress; each stop is a chapter.
 */
export function AboutJourney() {
  const section = useRef<HTMLElement>(null);
  const marker = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ctx = gsap.context(() => {
      if (!reduce)
        gsap.fromTo(
          marker.current,
          { top: "0%" },
          { top: "100%", ease: "none", scrollTrigger: { trigger: "[data-journey]", start: "top 40%", end: "bottom 60%", scrub: true } },
        );
      // One trigger for the whole journey. On every update, measure live which stop crosses the
      // reading line. Immune to pins elsewhere changing the page height after load.
      const stops = gsap.utils.toArray<HTMLElement>("[data-stop]");
      let current: HTMLElement | null = null;
      const pick = () => {
        const line = window.innerHeight * 0.55;
        // Active = the last stop whose top has crossed the reading line.
        let hit: HTMLElement | null = null;
        for (const s of stops) if (s.getBoundingClientRect().top <= line) hit = s;
        hit ??= stops[0] ?? null;
        if (hit === current) return;
        current?.removeAttribute("data-active");
        hit?.setAttribute("data-active", "");
        current = hit;
        if (hit && label.current) label.current.textContent = hit.dataset.stop ?? "";
      };
      gsap.to({}, { scrollTrigger: { trigger: "[data-journey]", start: "top bottom", end: "bottom top", onUpdate: pick, onRefresh: pick } });
      pick();
    }, section);
    return () => ctx.revert();
  }, []);

  return (
    <section ref={section} id="about" className={styles.about} aria-labelledby="about-title">
      <div className={styles.chapterHead}>
        <p className={styles.chapterNo}>07</p>
        <h2 id="about-title" className={styles.chapterTitle}>
          About Velora
        </h2>
      </div>
      <div data-journey className={styles.journey}>
        <div className={styles.rail} aria-hidden="true">
          <div ref={marker} className={styles.railMarker}>
            <span className={styles.railTag}>NOW READING</span>
            <span ref={label} className={styles.railLabel}>{aboutChapters[0].title}</span>
          </div>
          {aboutChapters.map((c, i) => (
            <span key={c.id} className={styles.railStop} style={{ top: `${(i / (aboutChapters.length - 1)) * 100}%` }} />
          ))}
        </div>
        <div className={styles.stops}>
          {aboutChapters.map((c, i) => (
            <article key={c.id} id={`about-${c.id}`} data-stop={c.title} className={styles.stop}>
              <p className={`${styles.stopNo} num`}>{String(i + 1).padStart(2, "0")} · {c.title}</p>
              <h3 className={styles.stopTitle}>{c.headline}</h3>
              {c.body.map((p, j) => (
                <p key={j} className={styles.stopBody}>{p}</p>
              ))}
              {c.list && (
                <ul className={styles.stopList}>
                  {c.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              )}
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
