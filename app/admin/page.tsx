import type { Metadata } from "next";
import { Nav } from "@/components/site/nav";
import { AdminDesk } from "@/components/admin/admin-desk";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

export default function AdminPage() {
  return (
    <>
      <Nav />
      <main id="main" style={{ maxWidth: "78rem", margin: "0 auto", padding: "7.5rem clamp(1.1rem, 4vw, 2.5rem) 6rem" }}>
        <h1 style={{ font: "500 clamp(2rem, 4vw, 3rem)/1.05 var(--font-sans)", letterSpacing: "-0.04em", marginBottom: "2rem" }}>Markets admin</h1>
        <AdminDesk />
      </main>
    </>
  );
}
