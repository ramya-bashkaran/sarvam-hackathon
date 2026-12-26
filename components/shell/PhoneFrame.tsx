"use client";
import { useCallback, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { ThemeButton } from "@/components/account/ThemeButton";

const KEY = "readora-phone-frame";
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === "true";
  } catch {
    return false;
  }
}

function write(value: boolean) {
  try {
    localStorage.setItem(KEY, value ? "true" : "false");
    if (value) document.documentElement.dataset.phoneFrame = "true";
    else delete document.documentElement.dataset.phoneFrame;
  } catch {}
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function usePhoneFrame() {
  const enabled = useSyncExternalStore(subscribe, read, () => false);
  const toggle = useCallback(() => write(!read()), []);
  const setEnabled = useCallback((next: boolean) => write(next), []);
  return { enabled, toggle, setEnabled };
}

/** Wraps the app in an Android phone frame on desktop when enabled in settings or via the switcher. */
export function PhoneFrame({ children }: { children: ReactNode }) {
  const { enabled, toggle } = usePhoneFrame();
  const [time, setTime] = useState("9:41");

  useEffect(() => {
    if (enabled) document.documentElement.dataset.phoneFrame = "true";
    else delete document.documentElement.dataset.phoneFrame;
  }, [enabled]);

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setTime(now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
    };
    updateTime();
    const interval = setInterval(updateTime, 30000);
    return () => clearInterval(interval);
  }, []);

  return (
    <>
      <div className="phone-mode-switcher" role="region" aria-label="Device view toggle">
        <ThemeButton className="phone-mode-theme-btn" />
        <button
          type="button"
          className="phone-mode-toggle-btn"
          onClick={toggle}
          title={enabled ? "Switch to Full Desktop View" : "Switch to Android Phone View"}
        >
          <span className="toggle-icon" aria-hidden="true">{enabled ? "💻" : "📱"}</span>
          <span>{enabled ? "Desktop View" : "Android Phone"}</span>
        </button>
      </div>

      <div className={`app-root ${enabled ? "in-phone-mode" : ""}`}>
        {enabled ? (
          <div className="android-phone-stage">
            <div className="android-chassis">
              <div className="android-notch">
                <div className="android-camera-hole" />
                <div className="android-earpiece" />
              </div>
              <div className="android-status-bar" aria-hidden="true">
                <span className="status-time">{time}</span>
                <div className="status-icons">
                  <span className="icon-wifi" title="Wi-Fi">📶</span>
                  <span className="icon-battery" title="Battery">🔋</span>
                </div>
              </div>
              <div className="android-screen">
                {children}
              </div>
              <div className="android-nav-bar" aria-hidden="true">
                <div className="android-home-pill" />
              </div>
            </div>
          </div>
        ) : (
          children
        )}
      </div>
    </>
  );
}
