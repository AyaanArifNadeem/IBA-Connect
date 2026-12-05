import { Skeleton } from "@/components/ui/skeleton";

type Variant = "cards" | "list" | "detail";

/**
 * Placeholder shown at once when a member clicks a link, while the page loads on the server.
 * It is only a layout hint: a heading bar, then cards, rows or a detail panel.
 */
export function PageSkeleton({ variant = "list" }: { variant?: Variant }) {
  return (
    <div role="status" aria-busy="true" aria-live="polite" className="space-y-5">
      <span className="sr-only">Loading…</span>
      <div className="flex items-center justify-between gap-3">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-9 w-32" />
      </div>
      {variant === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-32 rounded-xl" />
          ))}
        </div>
      ) : null}
      {variant === "list" ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      ) : null}
      {variant === "detail" ? (
        <div className="space-y-4">
          <Skeleton className="h-28 rounded-xl" />
          <Skeleton className="h-10 w-2/3" />
          <Skeleton className="h-40 rounded-xl" />
        </div>
      ) : null}
    </div>
  );
}
