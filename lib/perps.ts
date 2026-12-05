/** Markets Velora offers on Jupiter Perpetuals. */
export const perpAssetList = ["SOL", "ETH", "BTC"] as const;
export type Asset = (typeof perpAssetList)[number];
