import type { MetadataRoute } from "next";

/** Lets people install StewardFlow on a phone or computer; it opens in its own window */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "StewardFlow",
    short_name: "StewardFlow",
    description: "Requisitions, income and approvals for churches",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0f2338",
    theme_color: "#0f2338",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "New request", url: "/requests/new" },
      { name: "My approvals", url: "/approvals" },
    ],
  };
}
