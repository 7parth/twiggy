"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, KeyRound, ShieldCheck, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useTwiggy } from "@/components/TwiggyProvider";

export default function LoginPage() {
  const router = useRouter();
  const { mode, setSessionToken, pushNotice } = useTwiggy();
  const [jwtInput, setJwtInput] = useState("");
  const [busy, setBusy] = useState(false);

  const neonConfigured = Boolean(process.env.NEXT_PUBLIC_NEON_AUTH_URL);

  const handleConnectJwt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jwtInput.trim()) return;
    setBusy(true);
    await setSessionToken(jwtInput.trim());
    setBusy(false);
    router.push("/genie");
  };

  return (
    <AppShell>
      <div className="mx-auto grid max-w-4xl gap-6 py-6 md:grid-cols-2">
        <div className="blush-card flex flex-col justify-between rounded-[34px] border border-[var(--blush-deep)] p-8">
          <div>
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--sage)]">
              <Sparkles className="h-5 w-5" />
            </span>
            <h1 className="font-display mt-5 text-3xl font-bold leading-tight text-[var(--ink)]">
              Sign in to Twiggy Genie
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-[var(--ink-soft)]">
              Your carts, profiles, personal MCP tokens, and live orders are
              strictly isolated per user using verified Neon Auth JWTs.
            </p>
          </div>

          <div className="mt-8 flex items-center gap-3 rounded-2xl bg-[var(--surface)]/80 p-4 text-xs text-[var(--muted)] border border-[var(--border)]">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--sage-dark)]" />
            <span>
              Current mode:{" "}
              <strong className="text-[var(--ink)]">
                {mode === "live"
                  ? "Connected to Live FastAPI Backend"
                  : "Local Dataset Preview (120 kitchens · 3,000 dishes)"}
              </strong>
            </span>
          </div>
        </div>

        <div className="cream-card flex flex-col justify-between rounded-[34px] p-8">
          <div className="space-y-5">
            {neonConfigured ? (
              <div className="rounded-2xl bg-[var(--sage-tint)] p-4 text-xs font-semibold text-[var(--sage-dark)]">
                Neon Auth is configured at{" "}
                <code>{process.env.NEXT_PUBLIC_NEON_AUTH_URL}</code>.
              </div>
            ) : (
              <div className="rounded-2xl bg-[var(--honey-tint)] p-4 text-xs leading-relaxed text-[#7A4F0A] border border-[#EBB14A]/40">
                <strong>Neon Auth not configured yet:</strong> Email/password &
                Google sign-in activate as soon as <code>NEON_JWKS_URL</code>,{" "}
                <code>NEON_ISSUER</code>, and <code>NEON_AUDIENCE</code> are set
                on the backend.
              </div>
            )}

            <form onSubmit={handleConnectJwt} className="space-y-3">
              <label className="block text-xs font-bold uppercase tracking-[0.1em] text-[var(--muted)]">
                Connect with Neon Session JWT
                <div className="relative mt-2">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--muted)]" />
                  <textarea
                    rows={3}
                    value={jwtInput}
                    onChange={(e) => setJwtInput(e.target.value)}
                    placeholder="eyJhbGciOiJSUzI1NiIs..."
                    className="w-full resize-none rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] py-2.5 pl-10 pr-3 text-xs font-mono text-[var(--ink)] focus:border-[var(--sage-dark)] focus:outline-none"
                  />
                </div>
              </label>
              <button
                type="submit"
                disabled={busy || !jwtInput.trim()}
                className="btn-sage flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-xs font-extrabold cursor-pointer"
              >
                {busy ? "Verifying…" : "Verify & Connect"}
                <ArrowRight className="h-4 w-4" />
              </button>
            </form>

            {mode === "live" && (
              <button
                type="button"
                onClick={async () => {
                  await setSessionToken(null);
                  pushNotice("info", "Signed out to Local Preview mode.");
                }}
                className="btn-outline-ink w-full rounded-full px-5 py-2.5 text-xs font-bold cursor-pointer"
              >
                Sign out
              </button>
            )}
          </div>

          <div className="mt-6 border-t border-[var(--border)] pt-5 text-center">
            <Link
              href="/genie"
              className="text-xs font-bold text-[var(--sage-dark)] hover:underline"
            >
              Continue exploring in Local Dataset Preview →
            </Link>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
