import type { Metadata, Viewport } from "next";
import { PhoneFrame } from "@/components/shell/PhoneFrame";
import { themeStyle } from "@/lib/themes";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Readora: talk about every book you read", template: "%s · Readora" },
  description: "Read a book, talk about each chapter with BookieBee in Tamil or English, and keep the ideas for good.",
  openGraph: { type: "website", siteName: "Readora", locale: "en_IN" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Sets light or dark before the first paint, so the page doesn't flash.
const setMode = `try{var m=localStorage.getItem("readora-mode");if(m==="light"||m==="dark")document.documentElement.dataset.mode=m}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: setMode }} />
      </head>
      <body style={themeStyle("general")}><PhoneFrame>{children}</PhoneFrame></body>
    </html>
  );
}
