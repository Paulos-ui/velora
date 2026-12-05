import type { Metadata } from "next";
import { Nav } from "@/components/site/nav";
import { FloorsDesk } from "@/components/floors/floors-desk";

export const metadata: Metadata = { title: "Floors" };

export default function FloorsPage() {
  return (
    <>
      <Nav />
      <FloorsDesk />
    </>
  );
}
