"use client";
import { PageError } from "@/components/shell/PageError";

export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <main><PageError tall onRetry={retry} /></main>;
}
