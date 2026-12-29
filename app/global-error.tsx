"use client";
import { PageError } from "@/components/shell/PageError";
import { themeStyle } from "@/lib/themes";
import "./globals.css";

/** The whole app failed, layout and all, so this brings its own page. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={themeStyle("general")}>
        <title>Readora</title>
        <main><PageError tall onRetry={retry} /></main>
      </body>
    </html>
  );
}
