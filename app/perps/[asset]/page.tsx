import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Nav } from "@/components/site/nav";
import { PerpsTerminal } from "@/components/perps/terminal";
import { perpAssetList, type Asset } from "@/lib/perps";

export async function generateMetadata({ params }: { params: Promise<{ asset: string }> }): Promise<Metadata> {
  const { asset } = await params;
  return { title: `${asset.toUpperCase()}-PERP` };
}

export default async function PerpsPage({
  params,
  searchParams,
}: {
  params: Promise<{ asset: string }>;
  searchParams: Promise<{ side?: string; collateral?: string; leverage?: string }>;
}) {
  const asset = (await params).asset.toUpperCase();
  const q = await searchParams;
  const num = (v: string | undefined, min: number, max: number) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : undefined;
  };
  const initial = { side: q.side === "short" ? ("short" as const) : ("long" as const), collateral: num(q.collateral, 10, 1000), leverage: num(q.leverage, 1.1, 50) };
  if (!perpAssetList.includes(asset as Asset)) notFound();
  return (
    <>
      <Nav />
      <PerpsTerminal asset={asset as Asset} initial={initial} />
    </>
  );
}
