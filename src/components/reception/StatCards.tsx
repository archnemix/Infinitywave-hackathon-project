"use client";

interface StatCardsProps {
  total: number;
  booked: number;
  cancelled: number;
  /** True until the first successful load — shows placeholders, not zeros. */
  loading: boolean;
}

const TILES = [
  { key: "total", label: "Total", accent: "text-slate-900", bar: "bg-slate-400" },
  { key: "booked", label: "Booked", accent: "text-emerald-700", bar: "bg-emerald-500" },
  { key: "cancelled", label: "Cancelled", accent: "text-slate-600", bar: "bg-slate-400" },
] as const;

/** Three at-a-glance counters for the current filter result. */
export function StatCards({ total, booked, cancelled, loading }: StatCardsProps) {
  const values: Record<(typeof TILES)[number]["key"], number> = {
    total,
    booked,
    cancelled,
  };

  return (
    <dl className="grid grid-cols-3 gap-3 sm:gap-4" data-testid="stat-cards">
      {TILES.map((tile) => (
        <div
          key={tile.key}
          className="relative overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm"
        >
          <span
            className={`absolute inset-y-0 left-0 w-1 ${tile.bar}`}
            aria-hidden
          />
          <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">
            {tile.label}
          </dt>
          <dd
            className={`mt-1 text-2xl font-semibold tabular-nums ${tile.accent}`}
            data-testid={`stat-${tile.key}`}
          >
            {loading ? (
              <span className="inline-block h-6 w-10 animate-pulse rounded bg-slate-200" />
            ) : (
              values[tile.key]
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}
