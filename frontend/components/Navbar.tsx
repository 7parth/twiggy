"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  MapPin,
  Menu as MenuIcon,
  ShoppingBag,
  Sparkles,
  X,
} from "lucide-react";
import clsx from "clsx";
import { DietBadge } from "./Badges";
import { useTwiggy } from "./TwiggyProvider";

const NAV_LINKS = [
  { href: "/genie", label: "Genie" },
  { href: "/browse", label: "Browse" },
  { href: "/orders", label: "Orders" },
  { href: "/settings", label: "Settings" },
];

export function TwiggyLogo({ light = false }: { light?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-2">
      <span className="relative flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--bg)] shadow-sm transition group-hover:scale-105">
        <Sparkles className="h-4 w-4 text-[var(--sage)]" />
      </span>
      <span
        className={clsx(
          "font-display text-2xl font-bold tracking-tight leading-none",
          light ? "text-white" : "text-[var(--ink)]"
        )}
      >
        Twiggy
      </span>
    </Link>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const { cart, profile, mode, setCartDrawerOpen } = useTwiggy();
  const [mobileOpen, setMobileOpen] = useState(false);

  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/88 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-5">
          <TwiggyLogo />
          <div className="hidden items-center gap-2 md:flex">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface)] px-3 py-1 text-xs font-semibold text-[var(--ink-soft)] border border-[var(--border)] transition hover:border-[var(--border-strong)]"
            >
              <MapPin className="h-3.5 w-3.5 text-[var(--apricot)]" />
              {profile.locality}, {profile.city}
            </Link>
            <DietBadge diet={profile.diet} />
          </div>
        </div>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
          {NAV_LINKS.map((link) => {
            const active = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                className={clsx(
                  "rounded-full px-4 py-2 text-xs font-bold uppercase tracking-[0.12em] transition",
                  active
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "text-[var(--ink-soft)] hover:bg-[var(--bg-soft)]"
                )}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <Link
            href="/login"
            className={clsx(
              "hidden items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-bold sm:inline-flex border",
              mode === "live"
                ? "border-[var(--sage-dark)]/25 bg-[var(--sage-tint)] text-[var(--sage-dark)]"
                : "border-[#EBB14A]/45 bg-[var(--honey-tint)] text-[#7A4F0A]"
            )}
            title={
              mode === "live"
                ? "Connected to FastAPI backend"
                : "Interactive Local Dataset Preview — connect Neon Auth on /login"
            }
          >
            <span
              className={clsx(
                "h-2 w-2 rounded-full",
                mode === "live" ? "bg-[var(--sage-dark)]" : "bg-[var(--apricot)]"
              )}
            />
            {mode === "live" ? "Live API" : "Local Preview"}
          </Link>

          <button
            type="button"
            onClick={() => setCartDrawerOpen(true)}
            className="relative inline-flex h-10 items-center gap-2 rounded-full bg-[var(--blush)] px-3.5 text-xs font-bold text-[var(--ink)] border border-[var(--blush-deep)] transition hover:bg-[var(--blush-deep)]/60 cursor-pointer"
            aria-label={`Open cart (${itemCount} items)`}
          >
            <ShoppingBag className="h-4 w-4" />
            <span className="tabular-nums">{itemCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] md:hidden"
            aria-label="Toggle navigation menu"
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div className="motion-collapse md:hidden" inert={!mobileOpen}>
        <div className="overflow-hidden">
          <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-4 md:hidden">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg)] px-3 py-1 text-xs font-semibold">
                <MapPin className="h-3.5 w-3.5 text-[var(--apricot)]" />
                {profile.locality}, {profile.city}
              </span>
              <DietBadge diet={profile.diet} />
            </div>
            <div className="flex flex-col gap-1">
              {NAV_LINKS.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={clsx(
                    "rounded-2xl px-4 py-3 text-sm font-bold",
                    pathname === link.href
                      ? "bg-[var(--ink)] text-[var(--bg)]"
                      : "text-[var(--ink)] hover:bg-[var(--bg-soft)]"
                  )}
                >
                  {link.label}
                </Link>
              ))}
              <Link
                href="/login"
                onClick={() => setMobileOpen(false)}
                className="mt-1 rounded-2xl border border-[var(--border)] px-4 py-3 text-sm font-semibold text-[var(--muted)]"
              >
                {mode === "live" ? "Account (Live API)" : "Sign in / Connect Live API"}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
