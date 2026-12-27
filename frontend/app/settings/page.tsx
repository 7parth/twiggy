"use client";

import React, { useEffect, useState, useSyncExternalStore } from "react";
import {
  Check,
  Copy,
  KeyRound,
  MapPin,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import clsx from "clsx";
import { AppShell } from "@/components/AppShell";
import { useTwiggy } from "@/components/TwiggyProvider";
import {
  autocompletePlaces,
  generateToken,
  listTokens,
  revokeToken,
} from "@/lib/api";
import {
  ALLERGENS,
  CITIES,
  DIETS,
  formatError,
} from "@/lib/constants";
import type {
  Allergen,
  City,
  Diet,
  PersonalTokenInfo,
  PlaceSuggestion,
} from "@/lib/types";

const CONFIGURED_MCP_URL = process.env.NEXT_PUBLIC_MCP_URL ?? "";

export default function SettingsPage() {
  const { profile } = useTwiggy();
  const profileKey = JSON.stringify(profile);
  return <SettingsInner key={profileKey} />;
}

function SettingsInner() {
  const {
    profile,
    localities,
    accountId,
    mode,
    updateProfile,
    pushNotice,
  } = useTwiggy();

  const [city, setCity] = useState<City>(profile.city);
  const [locality, setLocality] = useState(profile.locality);
  const [address, setAddress] = useState(profile.address);
  const [placeId, setPlaceId] = useState<string | null>(profile.place_id);
  const [diet, setDiet] = useState<Diet>(profile.diet);
  const [allergens, setAllergens] = useState<Allergen[]>(profile.allergens);
  const [budget, setBudget] = useState<number>(profile.budget);
  const [saving, setSaving] = useState(false);

  // Google Places autocomplete (falls back silently to locality dropdown)
  const [placeQuery, setPlaceQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [placesSessionToken, setPlacesSessionToken] = useState<string | null>(null);
  const [placesAvailable, setPlacesAvailable] = useState(true);

  // Personal MCP Tokens
  const [tokens, setTokens] = useState<PersonalTokenInfo[]>([]);
  const [newRawToken, setNewRawToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!accountId) return;
    listTokens(accountId)
      .then(setTokens)
      .catch(() => setTokens([]));
  }, [accountId]);

  const localityOptions = Object.keys(localities[city] ?? { Central: [0, 0] });

  const handleCityChange = (nextCity: City) => {
    setCity(nextCity);
    setLocality("Central");
    setAddress("");
    setPlaceId(null);
    setSuggestions([]);
  };

  const handlePlaceSearch = async (val: string) => {
    setPlaceQuery(val);
    if (!accountId || !placesAvailable || val.trim().length < 3) {
      setSuggestions([]);
      return;
    }
    const token = placesSessionToken ?? crypto.randomUUID();
    if (!placesSessionToken) setPlacesSessionToken(token);
    try {
      const results = await autocompletePlaces(accountId, {
        city,
        query: val.trim(),
        session_token: token,
      });
      setSuggestions(results);
    } catch {
      setPlacesAvailable(false);
      setSuggestions([]);
    }
  };

  const toggleAllergen = (value: Allergen) => {
    setAllergens((prev) =>
      prev.includes(value) ? prev.filter((a) => a !== value) : [...prev, value]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await updateProfile(
        {
          city,
          locality,
          address,
          place_id: placeId,
          diet,
          allergens,
          budget: Math.max(50, Number(budget) || 500),
        },
        placesSessionToken
      );
      setPlacesSessionToken(null);
    } catch (err) {
      pushNotice("error", formatError((err as Error).message));
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateToken = async () => {
    if (!accountId) return;
    try {
      const created = await generateToken(accountId);
      setNewRawToken(created.token);
      setTokens(await listTokens(accountId));
      pushNotice("success", "Generated a new 30-day MCP token.");
    } catch (err) {
      pushNotice("error", formatError((err as Error).message));
    }
  };

  const handleRevoke = async (id: string) => {
    if (!accountId) return;
    try {
      await revokeToken(accountId, id);
      setTokens((prev) => prev.filter((t) => t.id !== id));
      pushNotice("info", "Token revoked.");
    } catch (err) {
      pushNotice("error", formatError((err as Error).message));
    }
  };

  const copyText = async (key: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 2000);
  };

  const browserOrigin = useSyncExternalStore(
    () => () => {},
    () => window.location.origin,
    () => ""
  );
  const mcpUrl = CONFIGURED_MCP_URL || (browserOrigin ? `${browserOrigin}/mcp` : "/mcp");
  const inspectorSnippet = `npx @modelcontextprotocol/inspector@2.13.0 --cli ${mcpUrl} \\\n  --transport http --header "Authorization: Bearer ${newRawToken ?? "<YOUR_TW_TOKEN>"}" --method tools/list`;

  return (
    <AppShell>
      {/* Foochi blush welcome header */}
      <section className="blush-card mb-8 rounded-[34px] border border-[var(--blush-deep)] p-6 sm:p-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[var(--muted)]">
          Profile & Safety Contract
        </p>
        <h1 className="font-display mt-1 text-3xl font-bold text-[var(--ink)] sm:text-4xl">
          Your dining guardrails
        </h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-soft)]">
          Every cart edit, Genie suggestion, and external MCP tool call reads
          these rules on the server. Updating your profile automatically
          invalidates any unconfirmed checkout previews.
        </p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        {/* Editable Profile Form */}
        <form onSubmit={handleSave} className="cream-card space-y-6 rounded-[32px] p-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
              City
              <select
                value={city}
                onChange={(e) => handleCityChange(e.target.value as City)}
                className="mt-2 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-semibold normal-case text-[var(--ink)]"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
              Locality
              <select
                value={locality}
                onChange={(e) => {
                  setLocality(e.target.value);
                  setPlaceId(null);
                }}
                className="mt-2 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-semibold normal-case text-[var(--ink)]"
              >
                {localityOptions.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {accountId && placesAvailable && (
            <div className="relative">
              <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                Address autocomplete (optional)
                <div className="relative mt-2">
                  <MapPin className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--apricot)]" />
                  <input
                    type="text"
                    value={placeQuery}
                    onChange={(e) => handlePlaceSearch(e.target.value)}
                    placeholder={`Search an address in ${city}…`}
                    className="w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] py-3 pl-10 pr-4 text-sm font-medium normal-case text-[var(--ink)]"
                  />
                </div>
              </label>
              {suggestions.length > 0 && (
                <div className="absolute z-20 mt-1 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-2 shadow-lg">
                  {suggestions.map((s) => (
                    <button
                      key={s.place_id}
                      type="button"
                      onClick={() => {
                        setPlaceId(s.place_id);
                        setAddress(s.label);
                        setPlaceQuery(s.label);
                        setSuggestions([]);
                      }}
                      className="block w-full rounded-xl px-3 py-2 text-left text-xs font-medium text-[var(--ink)] hover:bg-[var(--blush)]/60"
                    >
                      {s.label}
                    </button>
                  ))}
                  <p className="px-3 pt-1 text-[10px] text-[var(--muted)]">
                    Powered by Google
                  </p>
                </div>
              )}
            </div>
          )}

          <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
            Delivery address note
            <input
              type="text"
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setPlaceId(null);
              }}
              placeholder="Flat / street / landmark"
              className="mt-2 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-medium normal-case text-[var(--ink)]"
            />
          </label>

          <div>
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
              Diet (Jain ⊂ Veg ⊂ Egg ⊂ Non-veg)
            </p>
            <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
              {DIETS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setDiet(option.value)}
                  className={clsx(
                    "rounded-[20px] border p-3.5 text-left transition cursor-pointer",
                    diet === option.value
                      ? "border-[var(--sage-dark)] bg-[var(--sage-tint)]"
                      : "border-[var(--border)] bg-[var(--bg)] hover:bg-[var(--blush)]/45"
                  )}
                >
                  <p className="text-sm font-bold text-[var(--ink)]">
                    {option.label}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--muted)]">
                    {option.description}
                  </p>
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
              Allergen exclusions
            </p>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const selected = allergens.includes(a.value);
                return (
                  <button
                    key={a.value}
                    type="button"
                    onClick={() => toggleAllergen(a.value)}
                    className={clsx(
                      "rounded-full px-4 py-2 text-xs font-bold transition cursor-pointer border",
                      selected
                        ? "border-[var(--danger)]/40 bg-[var(--danger-tint)] text-[var(--danger)]"
                        : "border-[var(--border)] bg-[var(--bg)] text-[var(--ink-soft)] hover:bg-[var(--blush)]/50"
                    )}
                  >
                    {selected ? `No ${a.label}` : a.label}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
            Default budget threshold (₹)
            <input
              type="number"
              min={50}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(Number(e.target.value))}
              className="mt-2 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-sm font-bold normal-case tabular-nums text-[var(--ink)]"
            />
            <span className="mt-1.5 block text-[11px] font-medium normal-case text-[var(--muted)]">
              Orders above this amount (or strictly above ₹2,000) always ask
              for a second confirmation.
            </span>
          </label>

          <button
            type="submit"
            disabled={saving}
            className="btn-sage inline-flex w-full items-center justify-center gap-2 rounded-full px-6 py-3.5 text-sm font-extrabold cursor-pointer"
          >
            <ShieldCheck className="h-4 w-4" />
            {saving ? "Saving…" : "Save guardrails"}
          </button>
        </form>

        {/* Personal MCP Access Tokens */}
        <section className="cream-card flex flex-col gap-5 rounded-[32px] p-6">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--blush)] text-[var(--ink)]">
                <KeyRound className="h-5 w-5" />
              </div>
              <div>
                <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                  Personal MCP Tokens
                </h2>
                <p className="text-xs text-[var(--muted)]">
                  Connect Claude Desktop, Cursor, or MCP Inspector
                </p>
              </div>
            </div>
          </div>

          {mode !== "live" ? (
            <div className="rounded-2xl bg-[var(--honey-tint)] p-4 text-xs font-medium text-[#7A4F0A] border border-[#EBB14A]/40">
              Sign in with a live backend session on{" "}
              <a href="/login" className="font-bold underline">
                /login
              </a>{" "}
              to mint or revoke personal 30-day `tw_` tokens. You can still test
              Streamable HTTP directly via <code>POST /api/eval/token</code>.
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={handleGenerateToken}
                className="btn-ink w-full rounded-full px-5 py-3 text-xs font-extrabold uppercase tracking-[0.12em] cursor-pointer"
              >
                Generate 30-day MCP token
              </button>

              {newRawToken && (
                <div className="rounded-2xl border border-[var(--sage-dark)]/30 bg-[var(--sage-tint)] p-4">
                  <p className="text-xs font-bold text-[var(--sage-dark)]">
                    Copy now — this token won&apos;t be shown again
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="flex-1 truncate rounded-xl bg-[var(--surface)] px-3 py-2 text-xs text-[var(--ink)] border border-[var(--border)]">
                      {newRawToken}
                    </code>
                    <button
                      type="button"
                      onClick={() => copyText("token", newRawToken)}
                      className="btn-sage rounded-full p-2.5 cursor-pointer"
                      aria-label="Copy token"
                    >
                      {copiedKey === "token" ? (
                        <Check className="h-4 w-4" />
                      ) : (
                        <Copy className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>
              )}

              <ul className="space-y-2">
                {tokens.map((t) => (
                  <li
                    key={t.id}
                    className="flex items-center justify-between gap-2 rounded-2xl bg-[var(--bg)] px-4 py-3 text-xs border border-[var(--border)]"
                  >
                    <div>
                      <p className="font-bold text-[var(--ink)]">
                        Token {t.id.slice(0, 8)}
                      </p>
                      <p className="text-[var(--muted)] tabular-nums">
                        Expires {new Date(t.expires_at).toLocaleDateString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevoke(t.id)}
                      className="rounded-full p-2 text-[var(--danger)] hover:bg-[var(--danger-tint)] cursor-pointer"
                      aria-label="Revoke token"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </li>
                ))}
                {!tokens.length && (
                  <li className="rounded-2xl border border-dashed border-[var(--border-strong)] p-4 text-center text-xs text-[var(--muted)]">
                    No active personal tokens yet.
                  </li>
                )}
              </ul>
            </>
          )}

          <div className="mt-auto rounded-[24px] bg-[var(--ink)] p-4 text-[var(--bg)]">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-[0.12em] text-[var(--sage)]">
                Streamable HTTP · MCP Inspector
              </span>
              <button
                type="button"
                onClick={() => copyText("snippet", inspectorSnippet)}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[10px] font-bold hover:bg-white/20 cursor-pointer"
              >
                {copiedKey === "snippet" ? (
                  <>
                    <Check className="h-3 w-3" /> Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" /> Copy
                  </>
                )}
              </button>
            </div>
            <pre className="mt-2.5 overflow-x-auto text-[11px] leading-relaxed text-[#EEDFCB]">
              {inspectorSnippet}
            </pre>
          </div>
        </section>
      </div>
    </AppShell>
  );
}
