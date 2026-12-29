import type { MetadataRoute } from "next";

/** Lets a phone add Readora to its home screen, where it opens like an app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Readora",
    short_name: "Readora",
    description: "Read. Understand. Remember. Together.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffdf8c",
    theme_color: "#ffc93c",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
