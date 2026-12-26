"use client";

import { ArrowLeftRight, X } from "lucide-react";
import { usePresence } from "./usePresence";
import { useTwiggy } from "./TwiggyProvider";

export function RestaurantSwitchModal() {
  const {
    pendingSwitch: current,
    confirmSwitchRestaurant,
    dismissSwitchRestaurant,
    resolveRestaurantName,
    cart,
  } = useTwiggy();

  const { displayed: pendingSwitch, exiting } = usePresence(current);
  if (!pendingSwitch) return null;

  return (
    <div
      inert={exiting}
      data-lenis-prevent=""
      className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-[#1F1B18]/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Switch kitchen confirmation"
    >
      <div className="motion-dialog w-full max-w-md rounded-[30px] bg-[var(--surface)] p-6 shadow-2xl border border-[var(--border)]">
        <div className="flex items-start justify-between">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-[var(--apricot-tint)] text-[var(--apricot)]">
            <ArrowLeftRight className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={dismissSwitchRestaurant}
            className="rounded-full p-2 text-[var(--muted)] hover:bg-[var(--bg-soft)]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h3 className="font-display mt-4 text-2xl font-bold text-[var(--ink)]">
          Start a fresh cart?
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
          Your cart currently has items from{" "}
          <strong className="text-[var(--ink)]">
            {resolveRestaurantName(cart.restaurant_id)}
          </strong>
          . Replace them with{" "}
          <strong className="text-[var(--ink)]">{pendingSwitch.dishName}</strong>{" "}
          from{" "}
          <strong className="text-[var(--ink)]">
            {pendingSwitch.restaurantName}
          </strong>
          ?
        </p>

        <div className="mt-6 flex gap-2.5">
          <button
            type="button"
            onClick={dismissSwitchRestaurant}
            className="btn-outline-ink flex-1 rounded-full px-4 py-3 text-xs font-bold cursor-pointer"
          >
            Keep current cart
          </button>
          <button
            type="button"
            onClick={confirmSwitchRestaurant}
            className="btn-sage flex-1 rounded-full px-4 py-3 text-xs font-extrabold cursor-pointer"
          >
            Replace cart
          </button>
        </div>
      </div>
    </div>
  );
}
