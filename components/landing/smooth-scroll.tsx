"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** Lenis smooth scroll driving GSAP ScrollTrigger from one ticker. Off for reduced motion. */
export function SmoothScroll() {
  // Pinned scenes add scroll length after their data loads, so re-measure every trigger whenever
  // the document height changes (debounced). Otherwise later triggers fire at stale positions.
  useEffect(() => {
    let timer: number | undefined;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      // sort() re-orders triggers by page position so a pin created late (after its data loads)
      // still pushes every trigger below it down before positions are recomputed.
      timer = window.setTimeout(() => {
        ScrollTrigger.sort();
        ScrollTrigger.refresh();
      }, 150);
    });
    observer.observe(document.body);
    return () => {
      clearTimeout(timer);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true });
    lenis.on("scroll", ScrollTrigger.update);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, []);
  return null;
}

export { gsap, ScrollTrigger };
