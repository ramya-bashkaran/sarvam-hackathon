import type { ReactNode } from "react";
import { CommunityProfileBar } from "@/components/community/CommunityProfileBar";
import circle from "./circle.module.css";

export default function CommunityLayout({ children }: { children: ReactNode }) {
  return (
    <div className={circle.circle}>
      <CommunityProfileBar />
      {children}
    </div>
  );
}
