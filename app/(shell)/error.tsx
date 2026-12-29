"use client";
import { PageError } from "@/components/shell/PageError";

/** One page failed. The menu stays, so the reader can go somewhere else. */
export default function ErrorPage({ retry }: { error: unknown; retry: () => void }) {
  return <PageError onRetry={retry} />;
}
