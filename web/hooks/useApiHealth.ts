"use client";

import { useEffect, useState } from "react";
import { fetchHealth } from "@/lib/api";

export type ApiHealthState =
  | { kind: "checking" }
  | { kind: "ok"; status: string }
  | { kind: "unreachable" };

// Checks the API once on mount. The free API host sleeps when idle, so the
// first call can take about a minute; "checking" covers that wait.
export function useApiHealth(): ApiHealthState {
  const [state, setState] = useState<ApiHealthState>({ kind: "checking" });

  useEffect(() => {
    fetchHealth()
      .then((health) => setState({ kind: "ok", status: health.status }))
      .catch(() => setState({ kind: "unreachable" }));
  }, []);

  return state;
}
