export type BasisPoints = number;

export function decimalUnits(input: string, decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 24) throw new RangeError("Invalid decimals.");
  const match = /^([+-]?)(\d{1,36})(?:\.(\d{1,24}))?$/.exec(input);
  if (!match || (match[3]?.length ?? 0) > decimals) throw new RangeError("Invalid amount or precision.");
  const raw = BigInt(match[2] + (match[3] ?? "").padEnd(decimals, "0"));
  return match[1] === "-" ? -raw : raw;
}

export function formatUnits(raw: bigint, decimals: number) {
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 24) throw new RangeError("Invalid decimals.");
  const digits = (raw < 0n ? -raw : raw).toString().padStart(decimals + 1, "0");
  const str = decimals ? digits.slice(0, -decimals) + "." + digits.slice(-decimals) : digits;
  return (raw < 0n ? "-" : "") + str;
}

export function multiplyBps(raw: bigint, basisPoints: BasisPoints) {
  if (!Number.isSafeInteger(basisPoints)) throw new RangeError("Expected integer basis points.");
  return raw * BigInt(basisPoints) / 10_000n;
}

/** Convert using a scaled quote in target minor units per input unit. */
export function valueAtPrice(raw: bigint, tokenDecimals: number, priceMinor: bigint) {
  if (!Number.isInteger(tokenDecimals) || tokenDecimals < 0 || tokenDecimals > 24 || priceMinor < 0n) throw new RangeError("Invalid price.");
  return raw * priceMinor / (10n ** BigInt(tokenDecimals));
}
