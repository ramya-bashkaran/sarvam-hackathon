"use client";
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useSettings } from "@/components/reader/useSettings";

const WIDE = "(min-width: 60rem)";
const onWide = (listener: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", listener);
  return () => query.removeEventListener("change", listener);
};
/** Signing in happens outside the phone, because Google refuses to open inside a frame. */
const OUTSIDE = /^\/($|join\/|auth\/)/;

/** Shows Readora inside a drawn phone, when the reader asks for it. The phone holds a real narrow window, so nothing inside needs to know. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { settings, change } = useSettings();
  const path = usePathname();
  const frame = useRef<HTMLIFrameElement>(null);
  const wide = useSyncExternalStore(onWide, () => window.matchMedia(WIDE).matches, () => false);
  const inside = useSyncExternalStore(() => () => {}, () => window.top !== window, () => false);
  const outside = OUTSIDE.test(path);

  useEffect(() => {
    if (!inside || !outside) return;
    change({ phone: false });
    window.top?.location.assign(path);
  }, [inside, outside, path, change]);

  /** Keeps the screen the size of a real phone, and shrinks the whole drawing to fit the window. */
  const fit = useCallback((phone: HTMLDivElement | null) => {
    if (!phone) return;
    const resize = () => phone.style.setProperty("--fit", String(Math.min(1, (window.innerHeight - phone.offsetTop - 20) / phone.offsetHeight)));
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  if (!settings.phone || !wide || inside || outside) return children;

  function leave() {
    const at = frame.current?.contentWindow?.location;
    change({ phone: false });
    if (at) window.location.assign(at.pathname + at.search);
  }

  return (
    <div className="phone-stage">
      <button type="button" className="button" onClick={leave}>Leave phone view</button>
      <div className="phone" ref={fit}><iframe ref={frame} title="Readora on a phone" src={path} allow="microphone; camera; autoplay" /></div>
    </div>
  );
}
