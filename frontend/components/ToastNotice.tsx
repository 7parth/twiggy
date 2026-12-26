"use client";

import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import clsx from "clsx";
import { usePresence } from "./usePresence";
import { useTwiggy } from "./TwiggyProvider";

export function ToastNotice() {
  const { notice: current, clearNotice } = useTwiggy();
  const { displayed: notice, exiting } = usePresence(current);
  if (!notice) return null;

  const Icon =
    notice.kind === "error"
      ? AlertCircle
      : notice.kind === "success"
        ? CheckCircle2
        : Info;

  return (
    <div inert={exiting} className="motion-toast fixed bottom-6 left-1/2 z-[60] w-[calc(100%-2rem)] max-w-md -translate-x-1/2">
      <div
        role={notice.kind === "error" ? "alert" : "status"}
        className={clsx(
          "flex items-start gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-xl backdrop-blur-md",
          notice.kind === "error" &&
            "border-[var(--danger)]/30 bg-[#FFF5F3]/95 text-[#7E291F]",
          notice.kind === "success" &&
            "border-[var(--sage-dark)]/25 bg-[#F2FBF6]/95 text-[#1B4A33]",
          notice.kind === "info" &&
            "border-[var(--border-strong)] bg-[var(--surface)]/95 text-[var(--ink)]"
        )}
      >
        <Icon className="mt-0.5 h-4 w-4 shrink-0" />
        <span className="flex-1 leading-snug">{notice.text}</span>
        <button
          type="button"
          onClick={clearNotice}
          className="rounded-full p-0.5 opacity-70 hover:opacity-100"
          aria-label="Dismiss notification"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
