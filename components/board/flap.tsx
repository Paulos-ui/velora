"use client";

import { useEffect, useRef, useState } from "react";
import styles from "./flap.module.css";

const charset = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789%$¢.,:-+/?&'#·→";
const maxSteps = 6;

function stepPath(from: string, to: string) {
  if (from === to) return [];
  const a = Math.max(0, charset.indexOf(from));
  const b = charset.indexOf(to);
  if (b === -1) return [to];
  const distance = (b - a + charset.length) % charset.length;
  const steps = Math.min(maxSteps, distance);
  // Walk forward through the charset like a real drum, then land exactly on the target.
  const path: string[] = [];
  for (let i = 1; i < steps; i++) path.push(charset[(a + Math.round((distance * i) / steps)) % charset.length]);
  path.push(to);
  return path;
}

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** One split-flap character. Animates only when `char` changes. */
export function FlapCell({ char, delay = 0, tone, intro = false }: { char: string; delay?: number; tone?: "yes" | "no" | "tick"; intro?: boolean }) {
  const target = char.toUpperCase().slice(0, 1) || " ";
  const start = intro ? " " : target;
  const [face, setFace] = useState({ now: start, prev: start, key: 0 });
  const current = useRef(start);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    if (prefersReducedMotion()) {
      current.current = target;
      setFace((f) => ({ now: target, prev: target, key: f.key + 1 }));
      return;
    }
    const step = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--flap-step")) || 55;
    const path = stepPath(current.current, target);
    path.forEach((next, i) => {
      timers.current.push(
        window.setTimeout(() => {
          setFace((f) => ({ now: next, prev: current.current, key: f.key + 1 }));
          current.current = next;
        }, delay + i * step),
      );
    });
    // Settle: once the last flap has fallen, both halves show the final character.
    if (path.length)
      timers.current.push(window.setTimeout(() => setFace((f) => ({ ...f, prev: f.now })), delay + path.length * step + 10));
    return () => timers.current.forEach(clearTimeout);
  }, [target, delay]);

  const flipping = face.prev !== face.now;
  return (
    <span className={styles.cell} data-tone={tone} aria-hidden="true">
      <span className={styles.top}><span>{face.now}</span></span>
      <span className={styles.bottom}><span>{flipping ? face.prev : face.now}</span></span>
      {flipping && (
        <>
          <span key={`t${face.key}`} className={`${styles.top} ${styles.flipTop}`}><span>{face.prev}</span></span>
          <span key={`b${face.key}`} className={`${styles.bottom} ${styles.flipBottom}`}><span>{face.now}</span></span>
        </>
      )}
    </span>
  );
}

/**
 * A fixed-width run of flap cells. The real value is exposed to assistive tech once, as text,
 * so screen readers never hear the intermediate drum characters.
 */
export function FlapText({
  value,
  width,
  delay = 0,
  tone,
  className,
  label,
  intro,
}: {
  value: string;
  width: number;
  delay?: number;
  tone?: "yes" | "no" | "tick";
  className?: string;
  label?: string;
  /** Start blank and flip in on mount (headlines). */
  intro?: boolean;
}) {
  const padded = value.toUpperCase().slice(0, width).padEnd(width, " ");
  return (
    <span className={`${styles.run} ${className ?? ""}`}>
      <span className={styles.sr}>{label ?? value}</span>
      {Array.from(padded).map((c, i) => (
        <FlapCell key={i} char={c} tone={tone} intro={intro} delay={delay + i * 18} />
      ))}
    </span>
  );
}
