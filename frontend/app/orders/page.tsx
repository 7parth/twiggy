"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Bike, Clock, MapPin, PackageCheck, ShoppingBag } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { OrderStepper } from "@/components/OrderStepper";
import { useTwiggy } from "@/components/TwiggyProvider";
import { formatRupees } from "@/lib/constants";
import type { OrderView } from "@/lib/types";

function RouteVisual({ status }: { status: OrderView["status"] }) {
  const progress =
    status === "PLACED"
      ? 0.08
      : status === "ACCEPTED"
        ? 0.25
        : status === "PREPARING"
          ? 0.45
          : status === "OUT_FOR_DELIVERY"
            ? 0.78
            : status === "DELIVERED"
              ? 1
              : 0;

  return (
    <div className="relative overflow-hidden rounded-[26px] bg-gradient-to-br from-[#F3E9DB] via-[#FBF5EC] to-[#E6F2EB] p-5 border border-[var(--border)]">
      <svg
        viewBox="0 0 420 110"
        className="h-24 w-full"
        aria-hidden
      >
        <path
          d="M 28 82 Q 140 16, 230 62 T 392 34"
          fill="none"
          stroke="rgba(31,27,24,0.14)"
          strokeWidth="4"
          strokeDasharray="8 8"
          strokeLinecap="round"
        />
        <path
          d="M 28 82 Q 140 16, 230 62 T 392 34"
          fill="none"
          stroke="#6FBC95"
          strokeWidth="4.5"
          strokeLinecap="round"
          pathLength={1}
          strokeDasharray={`${progress} 1`}
        />
        <circle cx="28" cy="82" r="7" fill="#1F1B18" />
        <circle cx="392" cy="34" r="8" fill="#E9833E" />
      </svg>
      <div className="mt-1 flex items-center justify-between text-[11px] font-bold text-[var(--muted)]">
        <span className="inline-flex items-center gap-1">
          <ShoppingBag className="h-3.5 w-3.5 text-[var(--ink)]" />
          Kitchen
        </span>
        <span className="inline-flex items-center gap-1 text-[var(--sage-dark)]">
          <Bike className="h-3.5 w-3.5" />
          {status === "CANCELLED"
            ? "Stopped"
            : status === "DELIVERED"
              ? "Delivered"
              : "In transit"}
        </span>
        <span className="inline-flex items-center gap-1">
          <MapPin className="h-3.5 w-3.5 text-[var(--apricot)]" />
          You
        </span>
      </div>
    </div>
  );
}

export default function OrdersPage() {
  const { orders, profile, cancelOrder } = useTwiggy();
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  return (
    <AppShell>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--sage-dark)]">
            Live Order Simulator
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Your orders
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Active orders automatically refresh through Placed → Accepted →
            Preparing → On the way → Delivered.
          </p>
        </div>
        <Link
          href="/genie"
          className="btn-sage rounded-full px-5 py-3 text-xs font-extrabold"
        >
          Order with Genie
        </Link>
      </div>

      {!orders.length ? (
        <div className="blush-card-soft rounded-[34px] border border-[var(--blush-deep)] p-12 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--ink)] shadow-xs">
            <PackageCheck className="h-6 w-6" />
          </div>
          <h2 className="font-display mt-4 text-2xl font-bold text-[var(--ink)]">
            No orders yet
          </h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
            Ask Genie to build a safe cart and confirm your first order to watch
            the live lifecycle tracker right here.
          </p>
          <Link
            href="/browse"
            className="btn-outline-ink mt-6 inline-flex rounded-full bg-[var(--surface)]/70 px-6 py-3 text-xs font-bold"
          >
            Explore kitchens in {profile.city}
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          {orders.map((order) => {
            const canCancel = ["PLACED", "ACCEPTED"].includes(order.status);
            return (
              <article
                key={order.order_id}
                className="cream-card overflow-hidden rounded-[32px] p-6"
              >
                <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
                  <div className="space-y-5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                          Order #{order.order_id.slice(0, 8)}
                        </p>
                        <h2 className="font-display mt-0.5 text-2xl font-bold text-[var(--ink)] tabular-nums">
                          {formatRupees(order.total)}
                        </h2>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--blush)] px-3 py-1 text-xs font-bold text-[var(--ink)] tabular-nums">
                        <Clock className="h-3.5 w-3.5" />
                        ETA {order.eta_minutes} min
                      </span>
                    </div>

                    <OrderStepper order={order} />
                    <RouteVisual status={order.status} />

                    {canCancel && (
                      <div>
                        {confirmCancelId === order.order_id ? (
                          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-[var(--danger-tint)] p-3 text-xs font-semibold text-[var(--danger)]">
                            <span className="flex-1">
                              Cancel this order before preparation starts?
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                await cancelOrder(order.order_id);
                                setConfirmCancelId(null);
                              }}
                              className="rounded-full bg-[var(--danger)] px-3.5 py-1.5 font-bold text-white cursor-pointer"
                            >
                              Yes, cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmCancelId(null)}
                              className="rounded-full bg-[var(--surface)] px-3 py-1.5 font-bold text-[var(--ink)] cursor-pointer"
                            >
                              Keep
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmCancelId(order.order_id)}
                            className="rounded-full border border-[var(--danger)]/35 px-4 py-2 text-xs font-bold text-[var(--danger)] transition hover:bg-[var(--danger-tint)] cursor-pointer"
                          >
                            Cancel order
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-[24px] bg-[var(--bg)] p-4 border border-[var(--border)]">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                        Items
                      </p>
                      <ul className="mt-2.5 space-y-2 text-sm">
                        {order.items.map((item) => (
                          <li
                            key={item.dish_id}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="font-medium text-[var(--ink-soft)]">
                              {item.quantity} × {item.name}
                            </span>
                            <span className="font-bold text-[var(--ink)] tabular-nums">
                              {formatRupees(item.unit_price * item.quantity)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="rounded-[24px] bg-[var(--bg)] p-4 border border-[var(--border)]">
                      <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">
                        Timeline
                      </p>
                      <ul className="mt-2.5 space-y-2 text-xs">
                        {order.timeline.map((ev, i) => (
                          <li
                            key={`${ev.status}-${i}`}
                            className="flex items-center justify-between text-[var(--ink-soft)]"
                          >
                            <span className="font-bold capitalize">
                              {ev.status.toLowerCase().replace(/_/g, " ")}
                            </span>
                            <span className="text-[var(--muted)] tabular-nums">
                              {new Date(ev.at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                                second: "2-digit",
                              })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
