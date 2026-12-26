import { MAX_LIVES } from "@/lib/play/types";

/** Five hearts. Filled ones are lives left today. */
export function Lives({ left, size = 20 }: { left: number; size?: number }) {
  return (
    <span className="lives" role="img" aria-label={`${left} of ${MAX_LIVES} lives left`}>
      {Array.from({ length: MAX_LIVES }, (_, i) => (
        <svg key={i} viewBox="0 0 24 24" width={size} height={size} data-lost={i >= left || undefined} aria-hidden="true">
          <path d="M12 21C5 15.5 2.5 12 2.5 8.3a4.8 4.8 0 0 1 9.5-1.8 4.8 4.8 0 0 1 9.5 1.8C21.5 12 19 15.5 12 21Z" strokeWidth="1.8" strokeLinejoin="round" />
        </svg>
      ))}
    </span>
  );
}
