"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ApiError, getMe, type Me } from "@/lib/api";
import { applyTheme } from "@/lib/theme";

export type MeStatus = "loading" | "ready" | "error";

// Loads the signed-in user. Visitors without a session go to /signin; with
// "onboarded", users who have not finished onboarding go to /onboarding.
export function useRequireMe(mode: "any" | "onboarded") {
  const router = useRouter();
  const [me, setMeState] = useState<Me | null>(null);
  const [status, setStatus] = useState<MeStatus>("loading");

  useEffect(() => {
    let cancelled = false;
    getMe()
      .then((data) => {
        if (cancelled) return;
        if (mode === "onboarded" && !data.profile.onboarding_completed) {
          router.replace("/onboarding");
          return;
        }
        applyTheme(data.preferences.theme);
        setMeState(data);
        setStatus("ready");
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        if (error instanceof ApiError && error.status === 401) {
          router.replace("/signin");
          return;
        }
        setStatus("error");
      });
    return () => {
      cancelled = true;
    };
  }, [mode, router]);

  const setMe = useCallback((next: Me) => {
    applyTheme(next.preferences.theme);
    setMeState(next);
  }, []);

  return { me, status, setMe };
}
