import type { Metadata } from "next";
import { Nav } from "@/components/site/nav";
import { SmoothScroll } from "@/components/landing/smooth-scroll";
import { AboutJourney } from "@/components/landing/about-journey";

export const metadata: Metadata = {
  title: "About",
  description: "What Velora is, how it works, its architecture, risks and sources.",
};

export default function AboutPage() {
  return (
    <>
      <SmoothScroll />
      <Nav />
      <main id="main" style={{ paddingTop: "4rem" }}>
        <AboutJourney />
      </main>
    </>
  );
}
