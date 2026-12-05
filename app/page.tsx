import { SmoothScroll } from "@/components/landing/smooth-scroll";
import { LandingBoardProvider } from "@/components/landing/board-context";
import { LandingNav } from "@/components/home/landing-nav";
import { Hero } from "@/components/home/hero";
import { HowItWorks } from "@/components/home/how-it-works";
import { Features } from "@/components/home/features";
import { PerpsSection } from "@/components/home/perps-section";
import { ReceiptChapter } from "@/components/home/receipt-chapter";
import { Faq } from "@/components/home/faq";
import { Partners, Close } from "@/components/home/close";
import styles from "@/components/home/home.module.css";

export default function Home() {
  return (
    <>
      <SmoothScroll />
      <LandingNav />
      <LandingBoardProvider>
        <main id="main" className={styles.page}>
          <Hero />
          <HowItWorks />
          <Features />
          <PerpsSection />
          <ReceiptChapter />
          <Faq />
          <Partners />
          <Close />
        </main>
      </LandingBoardProvider>
    </>
  );
}
