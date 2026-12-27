import type { ReactNode } from "react";
import type { GameKind } from "@/lib/games/types";

export interface GameDisplayInfo {
  icon: ReactNode;
  tileBg: string;
  tileColor: string;
  reward: string;
}

export const GAME_DISPLAY: Record<GameKind | "honey" | "reflex", GameDisplayInfo> = {
  match: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="8" width="14" height="18" rx="3" transform="rotate(-6 4 8)" fill="currentColor" fillOpacity="0.15" />
        <rect x="14" y="6" width="14" height="18" rx="3" fill="currentColor" fillOpacity="0.25" />
        <path d="M21 11v8M17 15h8" strokeWidth="2.2" />
        <circle cx="10" cy="18" r="2" fill="currentColor" stroke="none" />
      </svg>
    ),
    tileBg: "light-dark(#e8dcff, #2e2645)",
    tileColor: "light-dark(#6b42b8, #c6b0ff)",
    reward: "+1 life",
  },
  guess: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="4" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.2" />
        <rect x="17" y="4" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.1" />
        <rect x="4" y="17" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.1" />
        <rect x="17" y="17" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.2" />
        <path d="M7 12l2.5-5 2.5 5M8 10.5h3M20 7h5M22.5 7v5" strokeWidth="1.8" />
      </svg>
    ),
    tileBg: "light-dark(#e1f4e4, #1b3824)",
    tileColor: "light-dark(#2b783f, #81dba0)",
    reward: "+1 life",
  },
  ladder: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M9 4v24M23 4v24" />
        <path d="M9 9h14M9 16h14M9 23h14" strokeWidth="2.5" />
        <circle cx="16" cy="16" r="3" fill="currentColor" stroke="none" />
      </svg>
    ),
    tileBg: "light-dark(#e9e0ff, #2c2542)",
    tileColor: "light-dark(#6b44ab, #c8b1fa)",
    reward: "+1 life",
  },
  number: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="16" cy="16" r="12" fill="currentColor" fillOpacity="0.15" />
        <path d="M12 11l2-1v12M18 10h4c1.1 0 2 .9 2 2 0 1.5-1.5 2.5-3 3.5l-3 2.5h6" strokeWidth="2" />
      </svg>
    ),
    tileBg: "light-dark(#dff1ff, #1c3247)",
    tileColor: "light-dark(#256a9e, #8ec7f5)",
    reward: "+1 life",
  },
  equation: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="4" width="24" height="24" rx="5" fill="currentColor" fillOpacity="0.15" />
        <path d="M9 11h6M12 8v6M18 11h5M9 21h5M18 19h5M18 23h5" strokeWidth="2.2" />
      </svg>
    ),
    tileBg: "light-dark(#fff0ce, #3e3118)",
    tileColor: "light-dark(#9c6812, #f5c464)",
    reward: "+1 life",
  },
  builder: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="4" y="16" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.2" />
        <rect x="17" y="16" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.2" />
        <rect x="10.5" y="5" width="11" height="11" rx="2.5" fill="currentColor" fillOpacity="0.3" />
        <path d="M13.5 12.5l2.5-4.5 2.5 4.5M7 23h5M20 19v5h4" strokeWidth="1.8" />
      </svg>
    ),
    tileBg: "light-dark(#ffe7ee, #42232f)",
    tileColor: "light-dark(#b83961, #fca2bf)",
    reward: "+1 life",
  },
  honey: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M8 12c0-2 2-3 8-3s8 1 8 3c0 7-2 14-8 14S8 19 8 12Z" fill="currentColor" fillOpacity="0.2" />
        <ellipse cx="16" cy="11" rx="7" ry="2.5" strokeWidth="2" />
        <path d="M16 4v3M11 6l2 2M21 6l-2 2" strokeWidth="2" />
      </svg>
    ),
    tileBg: "light-dark(#fff0c9, #3f3115)",
    tileColor: "light-dark(#a16d12, #fcd06a)",
    reward: "+1 life",
  },
  reflex: {
    icon: (
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="16" cy="16" r="5" fill="currentColor" />
        <circle cx="16" cy="8" r="3.5" fill="currentColor" fillOpacity="0.25" />
        <circle cx="24" cy="16" r="3.5" fill="currentColor" fillOpacity="0.25" />
        <circle cx="16" cy="24" r="3.5" fill="currentColor" fillOpacity="0.25" />
        <circle cx="8" cy="16" r="3.5" fill="currentColor" fillOpacity="0.25" />
      </svg>
    ),
    tileBg: "light-dark(#fff0c9, #3f3115)",
    tileColor: "light-dark(#a16d12, #fcd06a)",
    reward: "+1 life",
  },
};
