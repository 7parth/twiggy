"use client";

import React, { useMemo } from "react";
import Link from "next/link";
import { SCENE_STOPS, useStoryMotion } from "./useStoryMotion";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  MessageCircle,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Terminal,
} from "lucide-react";
import clsx from "clsx";
import {
  CUISINES,
  formatRupees,
  getCuisineImage,
} from "@/lib/constants";
import { searchCatalogue } from "@/lib/sandbox";
import { DietDot, RatingPill, SpiceMeter } from "./Badges";
import { RestaurantSwitchModal } from "./RestaurantSwitchModal";
import { ToastNotice } from "./ToastNotice";
import { useTwiggy } from "./TwiggyProvider";

// Layer labels mapped precisely to exploded-bowl.jpg (layers sit left of center)
const LAYER_CALLOUTS = [
  { label: "NAAN & HERBS · DIET LOCK", startX: 49, y: 25 },
  { label: "SAFFRON SWIRL · SPICE 1–5", startX: 50, y: 34 },
  { label: "PANEER TIKKA · ZERO ALLERGENS", startX: 52, y: 49 },
  { label: "BASMATI · CONFIRMATION ID", startX: 50, y: 65 },
];

// 6 plinth tags mapped precisely to lineup-bowls.jpg
const LINEUP_TAGS = [
  { label: "BIRYANI", cuisine: "Biryani", x: 9.8, y: 39 },
  { label: "SOUTH INDIAN", cuisine: "South Indian", x: 26.2, y: 43 },
  { label: "NORTH INDIAN", cuisine: "North Indian", x: 42.3, y: 34 },
  { label: "STREET FOOD", cuisine: "Street Food", x: 57.6, y: 43 },
  { label: "CHINESE", cuisine: "Chinese", x: 73.5, y: 40 },
  { label: "HEALTHY", cuisine: "Healthy", x: 89.4, y: 43 },
];

const SCENES = [
  {
    image: "hero",
    file: "hero-bowl.jpg",
    alt: "Saffron paneer biryani in a matte espresso ceramic bowl",
  },
  {
    image: "exploded",
    file: "exploded-bowl.jpg",
    alt: "Floating naan, saffron masala, paneer tikka and basmati rice above a bowl",
  },
  {
    image: "pour",
    file: "pour-bowl.jpg",
    alt: "Tikka masala pouring over paneer and basmati rice",
  },
  {
    image: "lineup",
    file: "lineup-bowls.jpg",
    alt: "Six signature bowls arranged on staggered plinths",
  },
];

export function CinematicStory() {
  const { catalogue, profile, cart, mode, addOrEditCart } = useTwiggy();
  const { storyRef, stageRef, activeBeat, pastStory, goToScene } = useStoryMotion();
  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);

  // Real dishes matching the user's active city & safety rules for the Foochi showcase below the film
  const featuredPicks = useMemo(() => {
    if (!catalogue) return [];
    const menus = searchCatalogue(catalogue, profile, { limit: 8 });
    return menus
      .flatMap((m) =>
        m.dishes.slice(0, 1).map((d) => ({
          restaurantId: m.id,
          restaurantName: m.name,
          cuisine: m.cuisine,
          dish: d,
        }))
      )
      .slice(0, 6);
  }, [catalogue, profile]);

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Fixed Editorial Top Nav (transitions seamlessly past the hero film) */}
      <header
        className={clsx(
          "fixed inset-x-0 top-0 z-40 border-b transition-[background-color,border-color] duration-300",
          pastStory
            ? "border-[var(--border)] bg-[var(--bg)]/92 backdrop-blur-md"
            : "border-transparent bg-transparent"
        )}
      >
        <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-4 sm:px-7">
          <div className="flex items-center gap-3">
            <Link href="/" className="inline-flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--bg)]">
                <Sparkles className="h-4 w-4 text-[var(--sage)]" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight">
                TWIGGY
              </span>
            </Link>
            <span className="hidden rounded-full bg-[var(--surface)]/80 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--sage-dark)] border border-[var(--border)] sm:inline-flex">
              {profile.city} · {profile.diet}
            </span>
          </div>

          {/* Centered Ember & Bun editorial brand mark */}
          <button
            type="button"
            onClick={() => goToScene(0)}
            className="font-display hidden text-2xl font-bold tracking-[0.06em] uppercase text-[var(--ink)] lg:block cursor-pointer"
          >
            Twiggy{" "}
            <span className="italic font-medium tracking-normal text-[var(--apricot)]">
              Genie
            </span>
          </button>

          <nav className="flex items-center gap-2 sm:gap-4" aria-label="Main">
            <Link
              href="/login"
              className="hidden text-xs font-bold uppercase tracking-[0.14em] transition hover:text-[var(--sage-dark)] sm:inline"
            >
              {mode === "live" ? "Account" : "Sign in"}
            </Link>
            <Link
              href="/browse"
              className="hidden text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:text-[var(--sage-dark)] md:inline"
            >
              Menu
            </Link>
            <Link
              href="/orders"
              className="hidden text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:text-[var(--sage-dark)] md:inline"
            >
              Orders
            </Link>
            <Link
              href="/settings"
              className="hidden text-xs font-bold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:text-[var(--sage-dark)] lg:inline"
            >
              MCP
            </Link>
            <Link
              href="/genie"
              className="btn-outline-ink rounded-full px-4 py-2 text-[11px] font-extrabold uppercase tracking-[0.14em]"
            >
              Order Now
            </Link>
            <Link
              href="/browse"
              className="relative inline-flex h-9 items-center gap-1.5 rounded-full bg-[var(--surface)]/85 px-3 text-xs font-bold border border-[var(--border)]"
              aria-label={`Cart items: ${itemCount}`}
            >
              <ShoppingBag className="h-3.5 w-3.5" />
              <span className="tabular-nums">{itemCount}</span>
            </Link>
          </nav>
        </div>
      </header>

      {/* ================== CINEMATIC SCROLL STORY STAGE ================== */}
      <section
        ref={storyRef}
        id="story"
        className="relative h-[500svh] md:h-[600svh] bg-[#e9dfd1]"
      >
        <div ref={stageRef} className="story-stage sticky top-0 h-[100svh] w-full overflow-hidden bg-[#eae1d4]">
          <div className="story-film absolute inset-0 isolate">
            {SCENES.map(({ image, file, alt }, index) => (
              <div
                key={image}
                className={`story-plate story-${image}`}
                data-active={activeBeat === index}
                aria-hidden={activeBeat !== index}
              >
                <img
                  src={`/assets/${file}`}
                  alt={alt}
                  className="h-full w-full object-cover"
                  fetchPriority={index === 0 ? "high" : "auto"}
                  decoding="async"
                />
              </div>
            ))}
          </div>

          {/* Soft atmospheric vignette so edges feel effortless */}
          <div className="studio-vignette pointer-events-none absolute inset-0" />

          {/* ---------- UI Beat 1: Hero Copy ---------- */}
          <div
            className="story-copy story-intro pointer-events-none absolute inset-0 mx-auto max-w-[1440px] px-6 md:px-14"
            inert={activeBeat !== 0}
          >
            {/* Left block */}
            <div className="story-lead absolute left-6 right-6 top-24 md:left-14 md:right-auto md:top-[28%] md:max-w-[340px]">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--apricot)]">
                01 — Safe AI Ordering
              </p>
              <h1 className="font-display mt-3 text-[clamp(2.4rem,4.4vw,4.1rem)] font-bold leading-[0.98] tracking-[-0.02em] text-[var(--ink)]">
                Cravings,
                <br />
                ordered one
                <br />
                safe bite at a time.
              </h1>
              <div className="pointer-events-auto mt-6 hidden flex-wrap gap-3 md:flex">
                <Link
                  href="/genie"
                  className="btn-sage inline-flex items-center gap-2.5 rounded-full px-6 py-3.5 text-xs font-extrabold uppercase tracking-[0.14em]"
                >
                  Ask Genie
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/browse"
                  className="btn-outline-ink inline-flex items-center rounded-full px-5 py-3.5 text-xs font-bold uppercase tracking-[0.14em]"
                >
                  Browse Menu
                </Link>
              </div>
            </div>

            {/* Right block */}
            <div className="story-summary absolute bottom-14 left-6 right-6 md:bottom-auto md:left-auto md:right-14 md:top-[33%] md:max-w-[310px]">
              <h2 className="font-display hidden text-[clamp(1.8rem,3.1vw,2.75rem)] font-bold leading-[1.04] tracking-[0.02em] text-[var(--ink)] md:block">
                Filtered
                <br />
                to you.
              </h2>
              <p className="mt-0 max-w-[320px] text-sm font-medium leading-relaxed text-[var(--ink-soft)] md:mt-4 md:text-[15px]">
                Order from 120 kitchens across six cities through Genie or any
                MCP assistant — with diet, allergen, budget, and confirmation
                checks enforced in code.
              </p>
              <div className="pointer-events-auto mt-4 flex gap-2.5 md:hidden">
                <Link
                  href="/genie"
                  className="btn-sage inline-flex items-center gap-2 rounded-full px-5 py-3 text-xs font-extrabold uppercase tracking-[0.12em]"
                >
                  Ask Genie
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link
                  href="/browse"
                  className="btn-outline-ink inline-flex items-center rounded-full px-4 py-3 text-xs font-bold uppercase tracking-[0.12em]"
                >
                  Menu
                </Link>
              </div>
            </div>
          </div>

          {/* ---------- UI Beat 2: Exploded Layers & Leader Lines ---------- */}
          <div
            className="story-copy story-layers pointer-events-none absolute inset-0"
            inert={activeBeat !== 1}
          >
            <div className="story-layer-heading px-6 text-center">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--apricot)]">
                02 — The Guardrails
              </p>
              <h2 className="font-display mt-2 text-[clamp(1.8rem,3.6vw,3.15rem)] font-bold leading-none text-[var(--ink)]">
                Safety in every layer.
              </h2>
            </div>

            {/* Desktop animated leader lines & labels */}
            <div className="hidden md:block">
              {LAYER_CALLOUTS.map((item, idx) => (
                <div
                  key={item.label}
                  className="story-callout absolute flex items-center"
                  style={{
                    left: `${item.startX}%`,
                    "--row": `${item.y}%`,
                    "--delay": `${130 + idx * 52}ms`,
                  } as React.CSSProperties}
                >
                  <div
                    className="story-line h-[1.5px] origin-left bg-[var(--ink)]/75"
                    style={{ width: `${63 - item.startX}vw` }}
                  />
                  <span className="story-label flex items-center">
                    <span className="ml-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--sage-dark)]" />
                    <span className="ml-2 whitespace-nowrap rounded-full bg-[var(--surface)]/90 px-3.5 py-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--ink)] border border-[var(--border)] shadow-xs">
                      {item.label}
                    </span>
                  </span>
                </div>
              ))}
            </div>

            {/* Mobile compact guardrail chips below stage title */}
            <div className="mt-4 flex flex-wrap justify-center gap-1.5 px-4 md:hidden">
              {["Diet Lock", "Zero Allergens", "Spice 1–5", "Confirm ID"].map(
                (label) => (
                  <span
                    key={label}
                    className="rounded-full bg-[var(--surface)]/92 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.1em] text-[var(--ink)] border border-[var(--border)]"
                  >
                    {label}
                  </span>
                )
              )}
            </div>

            {/* Beat Prev / Next Arrows */}
            <button
              type="button"
              onClick={() => goToScene(0)}
              className="pointer-events-auto absolute left-5 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--surface)]/75 text-[var(--ink)] border border-[var(--border)] transition hover:bg-[var(--surface)] md:flex cursor-pointer"
              aria-label="Previous scene"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={() => goToScene(2)}
              className="pointer-events-auto absolute right-5 top-1/2 hidden h-12 w-12 -translate-y-1/2 items-center justify-center rounded-full bg-[var(--surface)]/75 text-[var(--ink)] border border-[var(--border)] transition hover:bg-[var(--surface)] md:flex cursor-pointer"
              aria-label="Next scene"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          {/* ---------- UI Beat 3: Pour / Genie MCP Flow ---------- */}
          <div
            className="story-copy story-chain pointer-events-none absolute inset-0 mx-auto max-w-[1440px] px-6 md:px-14"
            inert={activeBeat !== 2}
          >
            <div className="absolute left-6 right-6 top-24 max-w-md md:left-14 md:top-[26%]">
              <p className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[var(--apricot)]">
                03 — Genie & Remote MCP
              </p>
              <h2 className="font-display mt-3 text-[clamp(2.2rem,4vw,3.6rem)] font-bold leading-[0.98] text-[var(--ink)]">
                Ask once.
                <br />
                Always preview.
              </h2>
              <p className="mt-4 hidden text-[15px] font-medium leading-relaxed text-[var(--ink-soft)] md:block">
                Genie calls the exact same eight Streamable HTTP tools exposed to
                Claude, Cursor, and MCP Inspector — and never places an order
                without your explicit approval.
              </p>

              {/* Tactile mini MCP trace card */}
              <div className="mt-5 rounded-[24px] border border-[var(--border)] bg-[var(--surface)]/92 p-4 shadow-[var(--shadow-card)] backdrop-blur-md">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <Terminal className="h-3.5 w-3.5 text-[var(--sage-dark)]" />
                    Live Tool Chain
                  </span>
                  <span className="text-[var(--sage-dark)]">8 Tools</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                  {[
                    "search_restaurants",
                    "add_to_cart",
                    "preview_order",
                    "place_order",
                  ].map((tool, i) => (
                    <React.Fragment key={tool}>
                      <span
                        className={clsx(
                          "rounded-full px-2.5 py-1",
                          i === 3
                            ? "bg-[var(--sage-tint)] text-[var(--sage-dark)]"
                            : "bg-[var(--blush)]/75 text-[var(--ink)]"
                        )}
                      >
                        {tool}
                      </span>
                      {i < 3 && (
                        <span className="text-[var(--muted)]">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* ---------- UI Beat 4: 6-Bowl Line-Up ---------- */}
          <div
            className="story-copy story-final pointer-events-none absolute inset-0"
            inert={activeBeat !== 3}
          >
            <div className="mx-auto max-w-[1440px] px-6 pt-20 md:px-14">
              <div className="flex flex-col items-start justify-between gap-4 md:flex-row md:items-end">
                <div>
                  <h2 className="font-display text-[clamp(2rem,4vw,3.4rem)] font-bold leading-[0.98] text-[var(--ink)]">
                    A bowl for
                    <br />
                    every craving.
                  </h2>
                  <p className="font-display mt-1 text-xl italic text-[var(--muted)]">
                    120 kitchens · 6 cities · zero surprises.
                  </p>
                </div>
                <div className="pointer-events-auto flex flex-wrap gap-3">
                  <Link
                    href="/genie"
                    className="btn-sage inline-flex items-center gap-2 rounded-full px-6 py-3.5 text-xs font-extrabold uppercase tracking-[0.14em]"
                  >
                    Open Genie
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                  <Link
                    href="/browse"
                    className="btn-outline-ink inline-flex items-center rounded-full bg-[var(--surface)]/80 px-5 py-3.5 text-xs font-bold uppercase tracking-[0.14em]"
                  >
                    Explore All
                  </Link>
                </div>
              </div>
            </div>

            {/* Interactive plinth tags aligned directly above each real bowl */}
            <div className="hidden md:block">
              {LINEUP_TAGS.map((tag, idx) => (
                <Link
                  key={tag.label}
                  href={`/browse?cuisine=${encodeURIComponent(tag.cuisine)}`}
                  className="story-tag pointer-events-auto group absolute flex -translate-x-1/2 -translate-y-full flex-col items-center gap-1.5"
                  style={{
                    left: `${tag.x}%`,
                    top: `${tag.y}%`,
                    "--delay": `${170 + idx * 40}ms`,
                  } as React.CSSProperties}
                >
                  <span className="whitespace-nowrap rounded-full bg-[var(--surface)]/90 px-3 py-1 text-[10px] font-extrabold uppercase tracking-[0.14em] text-[var(--ink)] border border-[var(--border)] shadow-xs transition group-hover:bg-[var(--sage)] group-hover:border-[var(--sage-dark)]">
                    {tag.label}
                  </span>
                  <span className="h-5 w-[1.5px] bg-[var(--ink)]/55 transition group-hover:bg-[var(--sage-dark)]" />
                </Link>
              ))}
            </div>
          </div>

          <nav
            aria-label="Story scenes"
            className="absolute bottom-2 left-1/2 z-20 flex -translate-x-1/2"
          >
            {SCENE_STOPS.map((stop, idx) => (
              <button
                key={stop}
                type="button"
                onClick={() => goToScene(idx)}
                aria-label={`Jump to section ${idx + 1}`}
                aria-current={activeBeat === idx ? "step" : undefined}
                className="story-dash h-11 w-11 cursor-pointer"
              />
            ))}
          </nav>
        </div>
      </section>

      {/* ================== FOOCHI-INSPIRED LIVE SHOWCASE ================== */}
      <section className="mx-auto max-w-[1380px] px-4 py-20 sm:px-8">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--sage-dark)]">
              Safe Picks in {profile.city}
            </p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Specials filtered for you
            </h2>
            <p className="mt-2 max-w-xl text-sm text-[var(--muted)]">
              Matched to your active{" "}
              <strong className="text-[var(--ink)]">{profile.diet}</strong>{" "}
              profile
              {profile.allergens.length
                ? ` with no ${profile.allergens.map((a) => a.replace("_", " ")).join(", ")}`
                : ""}
              . Real items from the Twiggy catalogue.
            </p>
          </div>
          <Link
            href="/browse"
            className="inline-flex items-center gap-2 text-sm font-bold text-[var(--sage-dark)] hover:underline"
          >
            Browse full catalogue
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        {/* Foochi rounded cuisine strip */}
        <div className="mt-8 flex gap-2.5 overflow-x-auto pb-2">
          {CUISINES.map((cuisine) => (
            <Link
              key={cuisine}
              href={`/browse?cuisine=${encodeURIComponent(cuisine)}`}
              className="group inline-flex shrink-0 items-center gap-2.5 rounded-full border border-[var(--border)] bg-[var(--surface)] py-1.5 pl-1.5 pr-4 text-xs font-bold text-[var(--ink)] transition hover:border-[var(--blush-deep)] hover:bg-[var(--blush)]/60"
            >
              <img
                src={getCuisineImage(cuisine)}
                alt={cuisine}
                className="h-8 w-8 rounded-full object-cover"
              />
              {cuisine}
            </Link>
          ))}
        </div>

        {/* Signature Foochi Blush-Peach Rounded Cards */}
        <div className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {featuredPicks.map(({ restaurantId, restaurantName, cuisine, dish }) => (
            <article
              key={dish.id}
              className="blush-card group relative flex flex-col overflow-hidden rounded-[32px] p-5 border border-[var(--blush-deep)]/60 transition hover:-translate-y-1 hover:shadow-[var(--shadow-soft)]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="rounded-full bg-[var(--surface)]/85 px-3 py-1 text-[11px] font-bold text-[var(--ink-soft)] border border-[var(--border)]">
                  {cuisine}
                </span>
                <RatingPill rating={dish.rating} />
              </div>

              <div className="my-4 flex justify-center">
                <img
                  src={getCuisineImage(cuisine)}
                  alt={dish.name}
                  className="h-48 w-48 rounded-full object-cover shadow-[0_18px_36px_-18px_rgba(31,27,24,0.45)] transition duration-500 group-hover:scale-105"
                />
              </div>

              <div className="mt-auto">
                <div className="flex items-center justify-between gap-2">
                  <DietDot vegType={dish.veg_type} jainFriendly={dish.jain_friendly} showLabel />
                  <SpiceMeter level={dish.spice_level} />
                </div>

                <h3 className="font-display mt-2 text-xl font-bold text-[var(--ink)]">
                  {dish.name}
                </h3>
                <p className="text-xs font-medium text-[var(--muted)]">
                  {restaurantName} ·{" "}
                  <span className="inline-flex items-center gap-0.5 tabular-nums">
                    <Clock className="h-3 w-3" /> {dish.eta_minutes} min
                  </span>
                </p>

                <div className="mt-4 flex items-center justify-between">
                  <span className="font-display text-2xl font-bold text-[var(--ink)] tabular-nums">
                    {formatRupees(dish.price)}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      addOrEditCart(
                        { dish_id: dish.id, quantity: 1, operation: "add" },
                        { dishName: dish.name, restaurantName }
                      )
                    }
                    className="btn-sage flex h-11 w-11 items-center justify-center rounded-full shadow-md cursor-pointer"
                    aria-label={`Add ${dish.name} from ${restaurantName} (${restaurantId})`}
                  >
                    <Plus className="h-5 w-5 stroke-[2.5]" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* ================== GUARDRAIL ARCHITECTURE SECTION ================== */}
      <section className="mx-auto max-w-[1380px] px-4 pb-20 sm:px-8">
        <div className="rounded-[36px] border border-[var(--border)] bg-[var(--surface)] p-8 sm:p-12 shadow-[var(--shadow-card)]">
          <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--apricot)]">
            Built For Trust
          </p>
          <h2 className="font-display mt-2 max-w-2xl text-3xl font-bold tracking-tight sm:text-4xl">
            Guardrails live in code — never just in the system prompt.
          </h2>

          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {[
              {
                icon: ShieldCheck,
                title: "Allergen & Diet Locks",
                body: "Jain ⊂ Veg ⊂ Eggetarian ⊂ Non-veg and all 7 allergen labels are re-verified inside cart edits, preview generation, and final checkout.",
                accent: "bg-[var(--sage-tint)] text-[var(--sage-dark)]",
              },
              {
                icon: Lock,
                title: "Single-Use Confirmation IDs",
                body: "Every order requires an unexpired, cart-hash-bound confirmation ID from preview_order. Totals above ₹2,000 or over your default budget trigger a second approval.",
                accent: "bg-[var(--blush)] text-[var(--ink)]",
              },
              {
                icon: Search,
                title: "Prompt-Injection Resistant",
                body: "Raw restaurant descriptions are excluded from every public API and MCP schema. Untrusted menu text can never alter your profile or skip checkout confirmation.",
                accent: "bg-[var(--honey-tint)] text-[#7A4F0A]",
              },
            ].map(({ icon: Icon, title, body, accent }) => (
              <div
                key={title}
                className="rounded-[26px] border border-[var(--border)] bg-[var(--bg)] p-6"
              >
                <div
                  className={clsx(
                    "inline-flex h-11 w-11 items-center justify-center rounded-2xl",
                    accent
                  )}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="font-display mt-4 text-xl font-bold text-[var(--ink)]">
                  {title}
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--muted)]">
                  {body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ================== FOOTER ================== */}
      <footer className="border-t border-[var(--border)] bg-[var(--bg-soft)]">
        <div className="mx-auto flex max-w-[1380px] flex-col justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-8">
          <div>
            <p className="font-display text-2xl font-bold text-[var(--ink)]">
              Twiggy <span className="italic text-[var(--apricot)]">Genie</span>
            </p>
            <p className="mt-1 text-xs text-[var(--muted)]">
              {mode === "live"
                ? "Connected to live FastAPI Commerce API & MCP server."
                : "Exploring local preview. Sign in to save your preferences and orders."}
            </p>
          </div>
          <div className="flex flex-wrap gap-5 text-xs font-bold uppercase tracking-[0.12em] text-[var(--ink-soft)]">
            <Link href="/genie" className="hover:text-[var(--sage-dark)]">
              Genie Chat
            </Link>
            <Link href="/browse" className="hover:text-[var(--sage-dark)]">
              Browse
            </Link>
            <Link href="/orders" className="hover:text-[var(--sage-dark)]">
              Orders
            </Link>
            <Link href="/settings" className="hover:text-[var(--sage-dark)]">
              Profile & MCP
            </Link>
            <Link href="/login" className="hover:text-[var(--sage-dark)]">
              {mode === "live" ? "Account" : "Sign in"}
            </Link>
          </div>
        </div>
      </footer>

      {/* Fixed bottom-right Genie orb */}
      <Link
        href="/genie"
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-[var(--sage)] text-[#10241A] shadow-[0_14px_30px_-8px_rgba(37,100,69,0.5)] transition hover:scale-105 hover:bg-[var(--sage-hover)]"
        aria-label="Open Genie Assistant"
        title="Ask Genie"
      >
        <MessageCircle className="h-6 w-6" />
      </Link>

      <RestaurantSwitchModal />
      <ToastNotice />
    </div>
  );
}
