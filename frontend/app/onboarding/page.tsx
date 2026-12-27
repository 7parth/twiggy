"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check } from "lucide-react";
import clsx from "clsx";
import { AppShell } from "@/components/AppShell";
import { useTwiggy } from "@/components/TwiggyProvider";
import { ALLERGENS, CITIES, DIETS, formatError } from "@/lib/constants";
import type { Allergen, City, Diet } from "@/lib/types";

export default function OnboardingPage() {
  const router = useRouter();
  const { profile, localities, updateProfile, pushNotice } = useTwiggy();

  const [step, setStep] = useState(0);
  const [city, setCity] = useState<City>(profile.city);
  const [locality, setLocality] = useState(profile.locality);
  const [diet, setDiet] = useState<Diet>(profile.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(profile.allergens);
  const [budget, setBudget] = useState(profile.budget);
  const [saving, setSaving] = useState(false);

  const toggleAllergen = (a: Allergen) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const finish = async () => {
    setSaving(true);
    try {
      await updateProfile({ city, locality, diet, allergens, budget });
      router.push("/genie");
    } catch (err) {
      pushNotice("error", formatError((err as Error).message));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mx-auto max-w-2xl py-8">
        <div className="cream-card rounded-[36px] p-7 sm:p-10">
          <div
            className="flex items-center justify-center gap-2"
            role="img"
            aria-label={`Step ${step + 1} of 3`}
          >
            {[0, 1, 2].map((idx) => (
              <span
                key={idx}
                className={clsx(
                  "h-2 w-2.5 rounded-full transition-colors duration-300",
                  step === idx
                    ? "bg-[var(--sage)]"
                    : idx < step
                      ? "bg-[var(--sage-dark)]"
                      : "bg-[var(--ink)]/15"
                )}
              />
            ))}
          </div>

          {step === 0 && (
            <div className="motion-enter mt-8 text-center">
              <img
                src="/assets/cuisine-north-indian.jpg"
                alt="Curated Indian bowl"
                className="mx-auto h-40 w-40 rounded-full object-cover shadow-lg"
              />
              <h1 className="font-display mt-6 text-3xl font-bold text-[var(--ink)]">
                Diverse &amp; safe food
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
                Pick your diet once: Jain, Veg, Eggetarian, or Non-veg. Genie
                enforces it in code on every search and checkout.
              </p>
              <div className="mt-6 grid gap-2.5 text-left sm:grid-cols-2">
                {DIETS.map((d) => (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => setDiet(d.value)}
                    className={clsx(
                      "rounded-2xl border p-4 transition cursor-pointer",
                      diet === d.value
                        ? "border-[var(--sage-dark)] bg-[var(--sage-tint)]"
                        : "border-[var(--border)] bg-[var(--bg)]"
                    )}
                  >
                    <p className="text-sm font-bold text-[var(--ink)]">{d.label}</p>
                    <p className="mt-0.5 text-xs text-[var(--muted)]">
                      {d.description}
                    </p>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-sage mt-7 inline-flex items-center gap-2 rounded-full px-8 py-3.5 text-sm font-extrabold cursor-pointer"
              >
                Next <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          )}

          {step === 1 && (
            <div className="motion-enter mt-8 text-center">
              <img
                src="/assets/cuisine-healthy.jpg"
                alt="Allergen safe grain bowl"
                className="mx-auto h-40 w-40 rounded-full object-cover shadow-lg"
              />
              <h1 className="font-display mt-6 text-3xl font-bold text-[var(--ink)]">
                Exclude allergens
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
                Select any ingredients that must never enter your cart.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                {ALLERGENS.map((a) => {
                  const selected = allergens.includes(a.value);
                  return (
                    <button
                      key={a.value}
                      type="button"
                      onClick={() => toggleAllergen(a.value)}
                      className={clsx(
                        "rounded-full border px-5 py-2.5 text-xs font-bold transition cursor-pointer",
                        selected
                          ? "border-[var(--danger)]/40 bg-[var(--danger-tint)] text-[var(--danger)]"
                          : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink)]"
                      )}
                    >
                      {selected ? `No ${a.label}` : a.label}
                    </button>
                  );
                })}
              </div>
              <div className="mt-8 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(0)}
                  className="btn-outline-ink rounded-full px-6 py-3 text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  className="btn-sage inline-flex items-center gap-2 rounded-full px-8 py-3 text-sm font-extrabold cursor-pointer"
                >
                  Next <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="motion-enter mt-8 text-center">
              <img
                src="/assets/cuisine-south-indian.jpg"
                alt="Masala dosa bowl"
                className="mx-auto h-40 w-40 rounded-full object-cover shadow-lg"
              />
              <h1 className="font-display mt-6 text-3xl font-bold text-[var(--ink)]">
                City &amp; budget
              </h1>
              <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">
                Used for distance-based delivery ETAs and your soft spending
                guardrail.
              </p>
              <div className="mx-auto mt-6 grid max-w-md gap-4 text-left sm:grid-cols-2">
                <label className="text-xs font-bold text-[var(--muted)]">
                  City
                  <select
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value as City);
                      setLocality("Central");
                    }}
                    className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-semibold text-[var(--ink)]"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-xs font-bold text-[var(--muted)]">
                  Locality
                  <select
                    value={locality}
                    onChange={(e) => setLocality(e.target.value)}
                    className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-semibold text-[var(--ink)]"
                  >
                    {Object.keys(localities[city] ?? { Central: [0, 0] }).map(
                      (loc) => (
                        <option key={loc} value={loc}>
                          {loc}
                        </option>
                      )
                    )}
                  </select>
                </label>
                <label className="text-xs font-bold text-[var(--muted)] sm:col-span-2">
                  Default budget (₹)
                  <input
                    type="number"
                    min={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-bold tabular-nums text-[var(--ink)]"
                  />
                </label>
              </div>
              <div className="mt-8 flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="btn-outline-ink rounded-full px-6 py-3 text-xs font-bold cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={finish}
                  disabled={saving}
                  className="btn-sage inline-flex items-center gap-2 rounded-full px-8 py-3 text-sm font-extrabold cursor-pointer"
                >
                  <Check className="h-4 w-4" />
                  {saving ? "Saving…" : "Start ordering"}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
