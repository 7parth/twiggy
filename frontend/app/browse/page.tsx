"use client";

import React, { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Clock,
  Lock,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import clsx from "clsx";
import { AppShell } from "@/components/AppShell";
import { DietDot, RatingPill, SpiceMeter } from "@/components/Badges";
import { usePresence } from "@/components/usePresence";
import { useTwiggy } from "@/components/TwiggyProvider";
import { fetchMenu, fetchRestaurants } from "@/lib/api";
import {
  ALLERGENS,
  CUISINES,
  DIET_RANK,
  DIETS,
  formatAllergen,
  formatRupees,
  getCuisineImage,
} from "@/lib/constants";
import { getFullMenu, searchCatalogue } from "@/lib/sandbox";
import type { Allergen, Diet, Menu } from "@/lib/types";

function BrowseContent() {
  const params = useSearchParams();
  const { catalogue, profile, accountId, addOrEditCart } = useTwiggy();

  const [query, setQuery] = useState(params.get("q") ?? "");
  const [cuisine, setCuisine] = useState<string | null>(params.get("cuisine"));
  const [maxPrice, setMaxPrice] = useState<number | "">("");
  const [maxEta, setMaxEta] = useState<number | "">("");
  const [minRating, setMinRating] = useState<number>(0);
  const [maxSpice, setMaxSpice] = useState<number>(5);
  const [minSpice, setMinSpice] = useState<number>(0);
  const [extraDiet, setExtraDiet] = useState<Diet | null>(null);
  const [extraAllergens, setExtraAllergens] = useState<Allergen[]>([]);
  const [showFilters, setShowFilters] = useState(false);

  const [liveMenus, setLiveMenus] = useState<Menu[]>([]);
  const [loadedFilterKey, setLoadedFilterKey] = useState<string>("");
  const [menu, setMenu] = useState<Menu | "loading" | null>(null);
  const requestId = useRef(0);
  const { displayed: openMenu, exiting } = usePresence(menu);

  const filterKey = JSON.stringify({
    query,
    cuisine,
    extraDiet,
    extraAllergens,
    maxPrice,
    maxEta,
    minRating,
    minSpice,
    maxSpice,
  });
  const loading = Boolean(accountId) && loadedFilterKey !== filterKey;

  useEffect(() => {
    if (!accountId) return;
    let active = true;
    const key = filterKey;
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetchRestaurants(accountId, {
          query: query.trim() || undefined,
          cuisine: cuisine ?? undefined,
          diet: extraDiet ?? undefined,
          allergens: extraAllergens,
          max_price: maxPrice === "" ? undefined : Number(maxPrice),
          max_eta: maxEta === "" ? undefined : Number(maxEta),
          min_rating: minRating,
          min_spice: Math.max(1, minSpice),
          max_spice: maxSpice,
          limit: 30,
        });
        if (active) {
          setLiveMenus(res.restaurants);
          setLoadedFilterKey(key);
        }
      } catch {
        if (active) {
          setLiveMenus([]);
          setLoadedFilterKey(key);
        }
      }
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [
    accountId,
    filterKey,
    query,
    cuisine,
    extraDiet,
    extraAllergens,
    maxPrice,
    maxEta,
    minRating,
    minSpice,
    maxSpice,
  ]);

  const menus = useMemo(() => {
    if (accountId) return liveMenus;
    if (!catalogue) return [];
    return searchCatalogue(
      catalogue,
      profile,
      {
        query,
        cuisine,
        diet: extraDiet ?? undefined,
        allergens: extraAllergens,
        max_price: maxPrice === "" ? undefined : Number(maxPrice),
        max_eta: maxEta === "" ? undefined : Number(maxEta),
        min_rating: minRating,
        min_spice: minSpice,
        max_spice: maxSpice,
        limit: 40,
      },
      false
    );
  }, [
    accountId,
    liveMenus,
    catalogue,
    profile,
    query,
    cuisine,
    extraDiet,
    extraAllergens,
    maxPrice,
    maxEta,
    minRating,
    minSpice,
    maxSpice,
  ]);

  const handleOpenRestaurant = async (restId: string) => {
    const request = ++requestId.current;
    if (!accountId) {
      if (catalogue) setMenu(getFullMenu(catalogue, profile, restId));
      return;
    }
    setMenu("loading");
    try {
      const result = await fetchMenu(accountId, restId);
      if (requestId.current === request) setMenu(result);
    } catch {
      if (requestId.current === request) setMenu(null);
    }
  };

  const closeMenu = () => {
    requestId.current++;
    setMenu(null);
  };

  const toggleAllergen = (a: Allergen) => {
    setExtraAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const resetFilters = () => {
    setQuery("");
    setCuisine(null);
    setMaxPrice("");
    setMaxEta("");
    setMinRating(0);
    setMinSpice(0);
    setMaxSpice(5);
    setExtraDiet(null);
    setExtraAllergens([]);
  };

  return (
    <AppShell>
      {/* Header & Search */}
      <div className="mb-6 flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold text-[var(--sage-dark)]">
            Open kitchens in {profile.city}
          </p>
          <h1 className="font-display mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
            Browse safe menus
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Showing dishes allowed for{" "}
            <strong className="text-[var(--ink)]">{profile.diet}</strong>
            {profile.allergens.length
              ? ` · excluding ${profile.allergens.map(formatAllergen).join(", ")}`
              : ""}
            . Untrusted restaurant descriptions are stripped server-side.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative flex-1 md:w-80">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
            <input
              type="search"
              aria-label="Search dishes, cuisines, or kitchens"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dosa, paneer, biryani..."
              className="w-full rounded-full border border-[var(--border-strong)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:border-[var(--sage-dark)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--sage-dark)]"
            />
          </div>
          <button
            type="button"
            aria-expanded={showFilters}
            onClick={() => setShowFilters((v) => !v)}
            className={clsx(
              "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-xs font-bold transition cursor-pointer",
              showFilters
                ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)]"
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filters
          </button>
        </div>
      </div>

      {/* Horizontal Foochi Cuisine Pills */}
      <div className="mb-6 flex gap-2 overflow-x-auto pb-2">
        <button
          type="button"
          onClick={() => setCuisine(null)}
          className={clsx(
            "shrink-0 rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer border",
            cuisine === null
              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
              : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--blush)]/60"
          )}
        >
          All cuisines
        </button>
        {CUISINES.map((c) => {
          const active = cuisine === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => setCuisine(active ? null : c)}
              className={clsx(
                "inline-flex shrink-0 items-center gap-2 rounded-full border py-1 pl-1 pr-3.5 text-xs font-bold transition cursor-pointer",
                active
                  ? "border-[var(--sage-dark)] bg-[var(--sage-tint)] text-[var(--sage-dark)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--blush)]/60"
              )}
            >
              <img
                src={getCuisineImage(c)}
                alt=""
                className="h-7 w-7 rounded-full object-cover"
              />
              {c}
            </button>
          );
        })}
      </div>

      {/* Collapsible Filters Panel */}
      <div className="motion-collapse" inert={!showFilters}>
        <div className="overflow-hidden">
          <section className="cream-card mb-6 rounded-[28px] p-5">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
              <label className="block text-xs font-bold text-[var(--ink-soft)]">
                Max Price (₹)
                <input
                  type="number"
                  min={50}
                  value={maxPrice}
                  onChange={(e) =>
                    setMaxPrice(e.target.value ? Number(e.target.value) : "")
                  }
                  placeholder="e.g. 300"
                  className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block text-xs font-bold text-[var(--ink-soft)]">
                Max ETA (min)
                <input
                  type="number"
                  min={10}
                  value={maxEta}
                  onChange={(e) =>
                    setMaxEta(e.target.value ? Number(e.target.value) : "")
                  }
                  placeholder="e.g. 30"
                  className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm tabular-nums"
                />
              </label>
              <label className="block text-xs font-bold text-[var(--ink-soft)]">
                Min Rating
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value))}
                  className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value={0}>Any rating</option>
                  <option value={3.5}>3.5+</option>
                  <option value={4}>4.0+</option>
                  <option value={4.5}>4.5+</option>
                </select>
              </label>
              <label className="block text-xs font-bold text-[var(--ink-soft)]">
                Spice range ({minSpice}–{maxSpice})
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={minSpice}
                    onChange={(e) => setMinSpice(Number(e.target.value))}
                    className="w-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm tabular-nums"
                  />
                  <input
                    type="number"
                    min={0}
                    max={5}
                    value={maxSpice}
                    onChange={(e) => setMaxSpice(Number(e.target.value))}
                    className="w-1/2 rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-sm tabular-nums"
                  />
                </div>
              </label>
              <div className="text-xs font-bold text-[var(--ink-soft)]">
                Stricter diet filter
                <select
                  value={extraDiet ?? ""}
                  onChange={(e) =>
                    setExtraDiet((e.target.value || null) as Diet | null)
                  }
                  className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-3 py-2 text-sm"
                >
                  <option value="">Use profile ({profile.diet})</option>
                  {DIETS.map((d) => {
                    const loosens = DIET_RANK[d.value] > DIET_RANK[profile.diet];
                    return (
                      <option key={d.value} value={d.value} disabled={loosens}>
                        {d.label} {loosens ? "(profile locked)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 inline-flex items-center gap-1 text-xs font-bold text-[var(--muted)]">
                  <Lock className="h-3 w-3" /> Extra allergen exclusions:
                </span>
                {ALLERGENS.map((a) => {
                  const locked = profile.allergens.includes(a.value);
                  const selected = extraAllergens.includes(a.value);
                  return (
                    <button
                      key={a.value}
                      type="button"
                      disabled={locked}
                      onClick={() => toggleAllergen(a.value)}
                      className={clsx(
                        "rounded-full px-3 py-1 text-[11px] font-bold transition cursor-pointer",
                        locked &&
                          "bg-[var(--danger-tint)] text-[var(--danger)] cursor-not-allowed opacity-85",
                        !locked &&
                          selected &&
                          "bg-[var(--ink)] text-[var(--bg)]",
                        !locked &&
                          !selected &&
                          "bg-[var(--bg-soft)] text-[var(--ink-soft)] hover:bg-[var(--blush)]"
                      )}
                    >
                      {locked ? `✓ No ${a.label}` : a.label}
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="text-xs font-bold text-[var(--apricot)] hover:underline cursor-pointer"
              >
                Reset all
              </button>
            </div>
          </section>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-80 animate-pulse rounded-[32px] bg-[var(--blush)]/55"
            />
          ))}
        </div>
      ) : !menus.length ? (
        <div className="cream-card rounded-[32px] p-12 text-center">
          <p className="font-display text-2xl font-bold text-[var(--ink)]">
            No safe matches in {profile.city}
          </p>
          <p className="mt-2 text-sm text-[var(--muted)]">
            Try loosening your spice range, price ceiling, or search query. Your
            profile safety rules stay active.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="btn-sage mt-5 rounded-full px-6 py-3 text-xs font-extrabold cursor-pointer"
          >
            Reset search filters
          </button>
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
          {menus.map((menu) => (
            <article
              key={menu.id}
              className="motion-enter blush-card flex flex-col overflow-hidden rounded-[32px] border border-[var(--blush-deep)]/70 p-5 transition hover:shadow-[var(--shadow-soft)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src={getCuisineImage(menu.cuisine)}
                    alt={menu.cuisine}
                    className="h-16 w-16 shrink-0 rounded-full object-cover shadow-md"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display truncate text-xl font-bold text-[var(--ink)]">
                      {menu.name}
                    </h2>
                    <p className="text-xs font-medium text-[var(--muted)]">
                      {menu.cuisine} · {menu.city}
                    </p>
                  </div>
                </div>
                <RatingPill rating={menu.rating} />
              </div>

              <ul className="mt-5 space-y-2.5">
                {menu.dishes.map((dish) => (
                  <li
                    key={dish.id}
                    className="flex items-center justify-between gap-3 rounded-[20px] bg-[var(--surface)]/92 p-3 border border-[var(--border)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <DietDot
                          vegType={dish.veg_type}
                          jainFriendly={dish.jain_friendly}
                        />
                        <span className="truncate text-sm font-bold text-[var(--ink)]">
                          {dish.name}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-[var(--muted)]">
                        <span className="font-bold text-[var(--ink)] tabular-nums">
                          {formatRupees(dish.price)}
                        </span>
                        <span className="inline-flex items-center gap-0.5 tabular-nums">
                          <Clock className="h-3 w-3" /> {dish.eta_minutes}m
                        </span>
                        <SpiceMeter level={dish.spice_level} />
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        addOrEditCart(
                          {
                            dish_id: dish.id,
                            quantity: 1,
                            operation: "add",
                            constraints: {
                              diet: extraDiet ?? undefined,
                              allergens: extraAllergens,
                            },
                          },
                          { dishName: dish.name, restaurantName: menu.name }
                        )
                      }
                      className="btn-sage flex h-9 w-9 shrink-0 items-center justify-center rounded-full cursor-pointer"
                      aria-label={`Add ${dish.name} from ${menu.name}`}
                    >
                      <Plus className="h-4 w-4 stroke-[2.5]" />
                    </button>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => handleOpenRestaurant(menu.id)}
                className="btn-outline-ink mt-4 w-full rounded-full bg-[var(--surface)]/55 py-2.5 text-xs font-bold cursor-pointer"
              >
                View full safe menu
              </button>
            </article>
          ))}
        </div>
      )}

      {/* Full Restaurant Menu Modal */}
      {openMenu && (
        <div
          inert={exiting}
          className="motion-overlay fixed inset-0 z-50 flex justify-end bg-[#1F1B18]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Restaurant menu"
        >
          <button
            type="button"
            className="flex-1 cursor-default"
            onClick={closeMenu}
            aria-label="Close menu"
          />
          <div className="motion-drawer h-full w-full max-w-xl overflow-y-auto bg-[var(--bg)] p-6 shadow-2xl border-l border-[var(--border)]">
            {openMenu === "loading" ? (
              <div className="space-y-4">
                <div className="h-12 w-2/3 animate-pulse rounded-2xl bg-[var(--blush)]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--surface)]" />
                <div className="h-24 animate-pulse rounded-2xl bg-[var(--surface)]" />
              </div>
            ) : (
              <>
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <img
                      src={getCuisineImage(openMenu.cuisine)}
                      alt={openMenu.cuisine}
                      className="h-16 w-16 rounded-full object-cover shadow-md"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[var(--sage-dark)]">
                        {openMenu.cuisine}, {openMenu.is_open ? "open" : "closed"}
                      </p>
                      <h2 className="font-display text-2xl font-bold text-[var(--ink)]">
                        {openMenu.name}
                      </h2>
                      <div className="mt-1 flex items-center gap-2">
                        <RatingPill rating={openMenu.rating} />
                        <span className="text-xs text-[var(--muted)]">
                          {openMenu.dishes.length} safe dishes
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeMenu}
                    className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)]"
                    aria-label="Close menu"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {!openMenu.is_open && (
                  <div className="mt-4 rounded-2xl bg-[var(--danger-tint)] p-3.5 text-xs font-semibold text-[var(--danger)]">
                    This kitchen is currently closed and cannot accept orders.
                  </div>
                )}

                <ul className="mt-6 space-y-3">
                  {openMenu.dishes.map((dish) => (
                    <li
                      key={dish.id}
                      className="cream-card flex items-center justify-between gap-4 rounded-[22px] p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <DietDot
                            vegType={dish.veg_type}
                            jainFriendly={dish.jain_friendly}
                            showLabel
                          />
                          <SpiceMeter level={dish.spice_level} />
                        </div>
                        <h3 className="mt-1.5 text-base font-bold text-[var(--ink)]">
                          {dish.name}
                        </h3>
                        <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-[var(--muted)] tabular-nums">
                          <span>{formatRupees(dish.price)}</span>
                          <span>Prep {dish.prep_minutes}m</span>
                          <span>ETA {dish.eta_minutes}m</span>
                          <span>★ {dish.rating.toFixed(1)}</span>
                        </p>
                        {dish.allergens.length > 0 && (
                          <div className="mt-1.5 flex flex-wrap gap-1">
                            {dish.allergens.map((a) => (
                              <span
                                key={a}
                                className="rounded-full bg-[var(--bg-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]"
                              >
                                Contains {formatAllergen(a)}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        disabled={!openMenu.is_open}
                        onClick={() =>
                          addOrEditCart(
                            { dish_id: dish.id, quantity: 1, operation: "add" },
                            {
                              dishName: dish.name,
                              restaurantName: openMenu.name,
                            }
                          )
                        }
                        className="btn-sage inline-flex shrink-0 items-center gap-1 rounded-full px-4 py-2.5 text-xs font-extrabold cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Add
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}

export default function BrowsePage() {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="h-96 animate-pulse rounded-[32px] bg-[var(--blush)]/40" />
        </AppShell>
      }
    >
      <BrowseContent />
    </Suspense>
  );
}
