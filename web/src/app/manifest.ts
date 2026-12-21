import type { MetadataRoute } from "next";

// Web app manifest, served at /manifest.webmanifest. Two consumers:
//
// 1. Browsers offering "Install app" / "Add to Home screen". No service
//    worker: nothing here needs to work offline.
// 2. The Android app (android/, a Trusted Web Activity built with Bubblewrap),
//    whose twa-manifest.json mirrors the name, colours, icons and start URL
//    below. Change one, change the other, and rebuild the AAB.
//
// The raster icons are rendered by infra/play-store/tools/build-graphics.mjs
// from src/app/icon.svg; rerun it rather than editing them by hand.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/home",
    name: "BorrowVault",
    short_name: "BorrowVault",
    description: "Borrow, lend and share with verified neighbours in your own community.",
    start_url: "/home",
    scope: "/",
    display: "standalone",
    background_color: "#fafafa",
    theme_color: "#2f7a4f",
    categories: ["lifestyle", "shopping", "social"],
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
