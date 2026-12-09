import type { MetadataRoute } from "next";

/** Lets phones add Velora to the home screen and open it full screen, like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Velora",
    short_name: "Velora",
    description: "Prediction markets and perps on Solana. Read the price, then sign in your own wallet.",
    start_url: "/markets",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#09120d",
    theme_color: "#09120d",
    categories: ["finance"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
