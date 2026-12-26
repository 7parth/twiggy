import { Check, Clock, XCircle } from "lucide-react";
import clsx from "clsx";
import { ORDER_STAGES } from "@/lib/constants";
import type { OrderView } from "@/lib/types";

export function OrderStepper({
  order,
  compact = false,
}: {
  order: OrderView;
  compact?: boolean;
}) {
  const cancelled = order.status === "CANCELLED";
  const currentIndex = cancelled
    ? -1
    : ORDER_STAGES.findIndex((s) => s.status === order.status);

  if (cancelled) {
    return (
      <div className="flex items-center gap-2.5 rounded-2xl bg-[var(--danger-tint)] px-3.5 py-2.5 text-sm font-semibold text-[var(--danger)]">
        <XCircle className="h-4 w-4 shrink-0" />
        <span>Order cancelled</span>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs font-semibold">
        <span className="text-[var(--sage-dark)] uppercase tracking-wider">
          {ORDER_STAGES[Math.max(0, currentIndex)]?.label ?? order.status}
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--muted)] tabular-nums">
          <Clock className="h-3.5 w-3.5" />
          {order.status === "DELIVERED"
            ? "Arrived"
            : `${order.remaining_minutes} min left`}
        </span>
      </div>

      <div className="relative flex items-center justify-between gap-1">
        {ORDER_STAGES.map((stage, idx) => {
          const done = idx < currentIndex || order.status === "DELIVERED";
          const active = idx === currentIndex && order.status !== "DELIVERED";
          return (
            <div key={stage.status} className="flex flex-1 flex-col items-center gap-1.5">
              <div className="flex w-full items-center">
                <div
                  className={clsx(
                    "h-1 flex-1 rounded-full transition-colors",
                    idx === 0
                      ? "opacity-0"
                      : idx <= currentIndex
                        ? "bg-[var(--sage)]"
                        : "bg-[var(--ink)]/12"
                  )}
                />
                <div
                  className={clsx(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[10px] font-bold transition-all",
                    done &&
                      "border-[var(--sage-dark)] bg-[var(--sage)] text-[#10241A]",
                    active &&
                      "border-[var(--apricot)] bg-[var(--apricot-tint)] text-[#9B4911] ring-4 ring-[var(--apricot)]/15",
                    !done &&
                      !active &&
                      "border-[var(--ink)]/15 bg-[var(--surface)] text-[var(--muted)]"
                  )}
                >
                  {done ? <Check className="h-3.5 w-3.5" /> : idx + 1}
                </div>
                <div
                  className={clsx(
                    "h-1 flex-1 rounded-full transition-colors",
                    idx === ORDER_STAGES.length - 1
                      ? "opacity-0"
                      : idx < currentIndex
                        ? "bg-[var(--sage)]"
                        : "bg-[var(--ink)]/12"
                  )}
                />
              </div>
              {!compact && (
                <span
                  className={clsx(
                    "text-center text-[10px] font-semibold leading-tight",
                    active || done ? "text-[var(--ink)]" : "text-[var(--muted)]"
                  )}
                >
                  {stage.label}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
