import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { PhoneFrame } from "@/components/shell/PhoneFrame";
import { themeStyle } from "@/lib/themes";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Readora", template: "%s · Readora" },
  description: "Read. Understand. Remember. Together.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

// Sets light or dark before the first paint, so the page doesn't flash.
const setMode = `try{var m=localStorage.getItem("readora-mode");if(m==="light"||m==="dark")document.documentElement.dataset.mode=m;var p=localStorage.getItem("readora-phone-frame");if(p==="true")document.documentElement.dataset.phoneFrame="true"}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={fontVariables} suppressHydrationWarning>
      <body style={themeStyle("general")}>
        <Script id="set-mode" strategy="beforeInteractive" dangerouslySetInnerHTML={{ __html: setMode }} />
        <PhoneFrame>{children}</PhoneFrame>
      </body>
    </html>
  );
}
