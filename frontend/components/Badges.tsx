import { Flame, Leaf, ShieldCheck, Star } from "lucide-react";
import clsx from "clsx";
import type { Diet } from "@/lib/types";

export function DietDot({
  vegType,
  jainFriendly = false,
  showLabel = false,
}: {
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly?: boolean;
  showLabel?: boolean;
}) {
  const color =
    vegType === "veg"
      ? "border-[#256445] text-[#256445]"
      : vegType === "egg"
        ? "border-[#B47A16] text-[#B47A16]"
        : "border-[#B44335] text-[#B44335]";
  const fill =
    vegType === "veg"
      ? "bg-[#256445]"
      : vegType === "egg"
        ? "bg-[#D99520]"
        : "bg-[#B44335]";
  const label = jainFriendly
    ? "Jain"
    : vegType === "veg"
      ? "Veg"
      : vegType === "egg"
        ? "Egg"
        : "Non-veg";

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={clsx(
          "inline-flex h-4 w-4 items-center justify-center rounded-[4px] border-[1.5px]",
          color
        )}
        role="img"
        aria-label={label}
        title={label}
      >
        <span className={clsx("h-2 w-2 rounded-full", fill)} />
      </span>
      {showLabel && (
        <span className="text-xs font-semibold text-[var(--ink-soft)]">
          {label}
        </span>
      )}
      {jainFriendly && showLabel && (
        <Leaf className="h-3 w-3 text-[#256445]" aria-hidden />
      )}
    </span>
  );
}

export function SpiceMeter({ level }: { level: number }) {
  const clamped = Math.max(0, Math.min(5, level));
  if (clamped === 0) {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--muted)]">
        No heat
      </span>
    );
  }
  return (
    <span
      className="inline-flex items-center gap-0.5"
      aria-label={`Spice level ${clamped} out of 5`}
      title={`Spice ${clamped}/5`}
    >
      {Array.from({ length: 5 }).map((_, i) => (
        <Flame
          key={i}
          className={clsx(
            "h-3 w-3",
            i < clamped
              ? "fill-[#E9833E] text-[#D96B27]"
              : "text-[#1F1B18]/18"
          )}
        />
      ))}
    </span>
  );
}

export function RatingPill({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--surface)]/90 px-2 py-0.5 text-xs font-bold text-[var(--ink)] tabular-nums border border-[var(--border)]">
      <Star className="h-3 w-3 fill-[#EBB14A] text-[#D4972C]" />
      {rating.toFixed(1)}
    </span>
  );
}

export function DietBadge({ diet }: { diet: Diet }) {
  const text =
    diet === "jain"
      ? "Jain"
      : diet === "veg"
        ? "Veg"
        : diet === "eggetarian"
          ? "Egg"
          : "Non-veg";
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--sage-tint)] px-2.5 py-1 text-xs font-semibold text-[var(--sage-dark)]">
      <ShieldCheck className="h-3.5 w-3.5" />
      {text}
    </span>
  );
}
