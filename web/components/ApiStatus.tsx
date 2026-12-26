"use client";

import { useApiHealth } from "@/hooks/useApiHealth";

export default function ApiStatus() {
  const state = useApiHealth();

  const text =
    state.kind === "checking"
      ? "Checking API..."
      : state.kind === "ok"
        ? `API: ${state.status}`
        : "API is not reachable.";

  return (
    <p role="status" className="api-status">
      {text}
    </p>
  );
}
