"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { formatAllergen, formatRupees } from "@/lib/constants";
import type { Preview } from "@/lib/types";
import { OrderStepper } from "./OrderStepper";
import { usePresence } from "./usePresence";
import { useTwiggy } from "./TwiggyProvider";

export function CartPanel({
  onPreviewInChat,
  compact = false,
}: {
  onPreviewInChat?: () => void;
  compact?: boolean;
}) {
  const {
    cart,
    orders,
    profile,
    resolveRestaurantName,
    setItemQuantity,
    removeItem,
    clearCart,
    createOrderPreview,
    confirmOrderPlacement,
    cancelOrder,
  } = useTwiggy();

  const [directPreview, setDirectPreview] = useState<Preview | null>(null);
  const [secondStage, setSecondStage] = useState(false);
  const { displayed: shownPreview, exiting } = usePresence(directPreview);
  const [busy, setBusy] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  const activeOrder = orders.find(
    (o) => !["DELIVERED", "CANCELLED"].includes(o.status)
  );
  const restaurantName = resolveRestaurantName(cart.restaurant_id);
  const highValue = cart.total > 2000;

  useEffect(() => {
    if (!directPreview) return;
    const tick = () => {
      const ms = new Date(directPreview.expires_at).getTime() - Date.now();
      setSecondsLeft(Math.max(0, Math.floor(ms / 1000)));
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [directPreview]);

  const handleCheckout = async () => {
    if (onPreviewInChat) {
      onPreviewInChat();
      return;
    }
    setBusy(true);
    const preview = await createOrderPreview();
    setBusy(false);
    if (preview) {
      setSecondStage(false);
      setDirectPreview(preview);
    }
  };

  const handleConfirmDirect = async () => {
    if (!directPreview) return;
    setBusy(true);
    const result = await confirmOrderPlacement(directPreview.confirmation_id);
    setBusy(false);
    if (!result) {
      setDirectPreview(null);
      return;
    }
    if (result.status === "SECOND_CONFIRMATION_REQUIRED" && result.preview) {
      setSecondStage(true);
      setDirectPreview(result.preview);
      return;
    }
    setDirectPreview(null);
  };

  return (
    <div className={compact ? "space-y-4" : "space-y-5"}>
      <section className="blush-card-soft rounded-[28px] border border-[var(--blush-deep)]/60 p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
              Your Cart
            </p>
            <h2 className="font-display mt-0.5 text-xl font-bold text-[var(--ink)]">
              {cart.items.length ? restaurantName : "Nothing yet"}
            </h2>
          </div>
          {cart.items.length > 0 && (
            <button
              type="button"
              onClick={clearCart}
              className="rounded-full p-2 text-[var(--muted)] transition hover:bg-[var(--danger-tint)] hover:text-[var(--danger)]"
              title="Clear cart"
              aria-label="Clear cart"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Active constraint chips */}
        <div className="mt-3 flex flex-wrap gap-1.5">
          <span className="rounded-full bg-[var(--sage-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--sage-dark)]">
            {cart.constraints.diet ?? profile.diet}
          </span>
          {Array.from(
            new Set([...profile.allergens, ...cart.constraints.allergens])
          ).map((a) => (
            <span
              key={a}
              className="rounded-full bg-[var(--surface)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--ink-soft)] border border-[var(--border)]"
            >
              No {formatAllergen(a)}
            </span>
          ))}
          {cart.constraints.max_total && (
            <span className="rounded-full bg-[var(--honey-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[#8A5B0E] tabular-nums">
              Max {formatRupees(cart.constraints.max_total)}
            </span>
          )}
          {cart.constraints.max_eta && (
            <span className="rounded-full bg-[var(--honey-tint)] px-2.5 py-0.5 text-[11px] font-semibold text-[#8A5B0E] tabular-nums">
              ≤ {cart.constraints.max_eta} min
            </span>
          )}
        </div>

        {!cart.items.length ? (
          <div className="mt-6 rounded-[22px] bg-[var(--surface)]/75 p-6 text-center border border-dashed border-[var(--border-strong)]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[var(--blush)] text-[var(--ink)]">
              <ShoppingBag className="h-5 w-5" />
            </div>
            <p className="mt-3 text-sm font-semibold text-[var(--ink)]">
              Your bowl is empty
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              Ask Genie for a safe pick or browse open kitchens in {profile.city}.
            </p>
            <Link
              href="/browse"
              className="btn-outline-ink mt-4 inline-flex items-center rounded-full px-4 py-2 text-xs font-bold"
            >
              Browse menu
            </Link>
          </div>
        ) : (
          <>
            <ul className="mt-4 space-y-2.5">
              {cart.items.map((item) => (
                <li
                  key={item.dish_id}
                  className="flex items-center justify-between gap-3 rounded-[20px] bg-[var(--surface)] p-3 border border-[var(--border)]"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-[var(--ink)]">
                      {item.name}
                    </p>
                    <p className="text-xs font-medium text-[var(--muted)] tabular-nums">
                      {formatRupees(item.unit_price)} each
                    </p>
                  </div>

                  {/* Foochi rounded quantity pill stepper */}
                  <div className="flex items-center gap-1.5 rounded-full bg-[var(--bg-soft)] p-1 border border-[var(--border)]">
                    <button
                      type="button"
                      onClick={() => setItemQuantity(item.dish_id, item.quantity - 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--ink)] transition hover:bg-[var(--blush)]"
                      aria-label={`Decrease quantity of ${item.name}`}
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="min-w-[1.5rem] text-center text-xs font-bold tabular-nums">
                      {String(item.quantity).padStart(2, "0")}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItemQuantity(item.dish_id, item.quantity + 1)}
                      className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--sage)] text-[#10241A] transition hover:bg-[var(--sage-hover)]"
                      aria-label={`Increase quantity of ${item.name}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeItem(item.dish_id)}
                    className="p-1 text-[var(--muted)] hover:text-[var(--danger)]"
                    aria-label={`Remove ${item.name}`}
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>

            {(cart.over_budget || highValue) && (
              <div className="mt-4 flex items-start gap-2.5 rounded-2xl bg-[var(--honey-tint)] px-3.5 py-2.5 text-xs font-semibold text-[#7A4F0A] border border-[#EBB14A]/40">
                {highValue ? (
                  <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--danger)]" />
                ) : (
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#B87D14]" />
                )}
                <span>
                  {highValue
                    ? "Total exceeds ₹2,000 — code guardrails require a second confirmation before placing."
                    : `Over your ${formatRupees(profile.budget)} default budget — a second confirmation will be required.`}
                </span>
              </div>
            )}

            <div className="mt-4 space-y-2 border-t border-[var(--border)] pt-4 text-sm">
              <div className="flex items-center justify-between text-[var(--muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="h-3.5 w-3.5" />
                  Estimated delivery
                </span>
                <span className="font-semibold text-[var(--ink)] tabular-nums">
                  {cart.eta_minutes} min
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[var(--ink)]">Total</span>
                <span className="font-display text-2xl font-bold text-[var(--ink)] tabular-nums">
                  {formatRupees(cart.total)}
                </span>
              </div>
              <div className="flex items-center justify-between text-[11px] text-[var(--muted)]">
                <span>
                  To {profile.locality}, {profile.city}
                </span>
                <span className="tabular-nums">Rev v{cart.version}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleCheckout}
              disabled={busy}
              className="btn-sage mt-4 flex w-full items-center justify-center gap-2 rounded-full px-5 py-3.5 text-sm font-extrabold tracking-wide cursor-pointer"
            >
              <Sparkles className="h-4 w-4" />
              {onPreviewInChat ? "Preview Order in Genie" : "Preview Order"}
            </button>
          </>
        )}
      </section>

      {/* Active Order mini tracker */}
      {activeOrder && (
        <section className="cream-card rounded-[26px] p-5">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                Active Order
              </p>
              <p className="text-sm font-bold text-[var(--ink)] tabular-nums">
                {formatRupees(activeOrder.total)} · {activeOrder.items.length}{" "}
                {activeOrder.items.length === 1 ? "item" : "items"}
              </p>
            </div>
            <Link
              href="/orders"
              className="text-xs font-bold text-[var(--sage-dark)] hover:underline"
            >
              Full tracker
            </Link>
          </div>
          <OrderStepper order={activeOrder} compact />
          {["PLACED", "ACCEPTED"].includes(activeOrder.status) && (
            <button
              type="button"
              onClick={() => cancelOrder(activeOrder.order_id)}
              className="mt-3 w-full rounded-full border border-[var(--danger)]/35 px-3 py-2 text-xs font-bold text-[var(--danger)] transition hover:bg-[var(--danger-tint)]"
            >
              Cancel order
            </button>
          )}
        </section>
      )}

      {/* Direct checkout confirmation modal (used on /browse cart drawer) */}
      {shownPreview && (
        <div
          inert={exiting}
          className="motion-overlay fixed inset-0 z-50 flex items-center justify-center bg-[#1F1B18]/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm order preview"
        >
          <div className="motion-dialog w-full max-w-md rounded-[30px] bg-[var(--surface)] p-6 shadow-2xl border border-[var(--border)]">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--sage-dark)]">
                  {secondStage ? "Step 2 of 2 · Second Approval" : "Order Preview"}
                </p>
                <h3 className="font-display mt-1 text-2xl font-bold text-[var(--ink)]">
                  {secondStage ? "Confirm this amount again" : "Ready to place?"}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDirectPreview(null)}
                className="rounded-full p-2 text-[var(--muted)] hover:bg-[var(--bg-soft)]"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {secondStage && (
              <div className="mt-4 rounded-2xl bg-[var(--danger-tint)] p-3.5 text-xs font-semibold text-[var(--danger)]">
                High-value guardrail triggered: please explicitly confirm{" "}
                {formatRupees(shownPreview.cart.total)} a second time.
              </div>
            )}

            <ul className="mt-4 space-y-2 rounded-2xl bg-[var(--bg)] p-4 text-sm">
              {shownPreview.cart.items.map((item) => (
                <li key={item.dish_id} className="flex justify-between gap-2">
                  <span className="text-[var(--ink-soft)]">
                    {item.quantity} × {item.name}
                  </span>
                  <span className="font-bold tabular-nums">
                    {formatRupees(item.unit_price * item.quantity)}
                  </span>
                </li>
              ))}
              <li className="flex justify-between border-t border-[var(--border)] pt-2 font-bold">
                <span>Total · {shownPreview.cart.eta_minutes} min</span>
                <span className="font-display text-lg tabular-nums">
                  {formatRupees(shownPreview.cart.total)}
                </span>
              </li>
            </ul>

            <p className="mt-3 flex items-center justify-between text-xs text-[var(--muted)] tabular-nums">
              <span>
                Delivering to {shownPreview.locality}, {shownPreview.city}
              </span>
              <span>
                Expires in {Math.floor(secondsLeft / 60)}:
                {String(secondsLeft % 60).padStart(2, "0")}
              </span>
            </p>

            <div className="mt-5 flex gap-2.5">
              <button
                type="button"
                onClick={() => setDirectPreview(null)}
                className="btn-outline-ink flex-1 rounded-full px-4 py-3 text-xs font-bold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDirect}
                disabled={busy || secondsLeft === 0}
                className="btn-sage flex-1 rounded-full px-4 py-3 text-xs font-extrabold cursor-pointer"
              >
                {secondStage ? "Confirm again & place" : "Confirm & place order"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
