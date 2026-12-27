"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { MessageCircle, X } from "lucide-react";
import { CartPanel } from "./CartPanel";
import { Navbar } from "./Navbar";
import { RestaurantSwitchModal } from "./RestaurantSwitchModal";
import { ToastNotice } from "./ToastNotice";
import { usePresence } from "./usePresence";
import { useTwiggy } from "./TwiggyProvider";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { cartDrawerOpen, setCartDrawerOpen } = useTwiggy();

  const { displayed, exiting } = usePresence(cartDrawerOpen ? true : null);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)]">
      <Navbar />
      <main className="motion-page mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
        {children}
      </main>

      {/* Slide-over Cart drawer (accessible on every inner route) */}
      {displayed && (
        <div
          inert={exiting}
          role="dialog"
          aria-modal="true"
          aria-label="Cart"
          className="motion-overlay fixed inset-0 z-50 flex justify-end bg-[#1F1B18]/40 backdrop-blur-xs"
        >
          <button
            type="button"
            className="flex-1 cursor-default"
            aria-label="Close cart drawer"
            onClick={() => setCartDrawerOpen(false)}
          />
          <aside
            className="motion-drawer h-full w-full max-w-md overflow-y-auto bg-[var(--bg)] p-5 shadow-2xl border-l border-[var(--border)]"
            aria-label="Shopping cart"
          >
            <div className="mb-4 flex items-center justify-between">
              <span className="font-display text-xl font-bold text-[var(--ink)]">
                Cart & Active Order
              </span>
              <button
                type="button"
                onClick={() => setCartDrawerOpen(false)}
                className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)] border border-[var(--border)] text-[var(--ink)]"
                aria-label="Close cart"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CartPanel compact />
          </aside>
        </div>
      )}

      {/* Floating Genie button outside /genie */}
      {pathname !== "/genie" && pathname !== "/login" && (
        <Link
          href="/genie"
          className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--sage)] text-[#10241A] shadow-[0_10px_24px_-10px_rgba(31,27,24,0.38)] transition-colors hover:bg-[var(--sage-hover)] active:scale-95"
          aria-label="Open Genie Assistant"
          title="Ask Genie"
        >
          <MessageCircle className="h-6 w-6" />
        </Link>
      )}

      <RestaurantSwitchModal />
      <ToastNotice />
    </div>
  );
}
