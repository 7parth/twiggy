"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { isAuthError } from "@neon/auth/next";
import { ArrowRight, ShieldCheck, UtensilsCrossed } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { useTwiggy } from "@/components/TwiggyProvider";
import { authClient } from "@/lib/auth/client";

const input = "mt-1.5 w-full rounded-2xl border border-[var(--border-strong)] bg-[var(--bg)] px-4 py-3 text-base font-normal outline-none focus:border-[var(--sage-dark)] focus:ring-2 focus:ring-[var(--sage)]";
const primary = "btn-sage flex w-full items-center justify-center gap-2 rounded-full px-5 py-3 text-sm font-bold disabled:opacity-60";
const secondary = "btn-outline-ink w-full rounded-full px-5 py-3 text-sm font-bold disabled:opacity-60";

export default function LoginPage() {
  const { accountId, accountEmail, authEnabled, profileLoadedFromServer, sessionError } = useTwiggy();
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const email = String(fields.get("email")).trim();
    const password = String(fields.get("password"));
    const name = String(fields.get("name") ?? "").trim();
    if (signup && !name) return setError("Enter your name.");
    setBusy(true);
    setError("");
    try {
      const result = signup
        ? await authClient.signUp.email({ email, password, name })
        : await authClient.signIn.email({ email, password });
      if (result.error) {
        setError(result.error.code === "INVALID_EMAIL_OR_PASSWORD"
          ? "Check your email and password and try again."
          : result.error.message || "Could not sign in. Please try again.");
      } else if (signup && !result.data?.token) {
        setError("Check your inbox to verify your email before signing in.");
      } else {
        window.location.replace("/auth/complete");
        return;
      }
    } catch (cause) {
      if (isAuthError(cause) && cause.status === 401) {
        setError("Check your email and password and try again.");
      } else if (isAuthError(cause) && cause.status === 429) {
        setError("Too many attempts. Please wait a moment and try again.");
      } else if (isAuthError(cause) && cause.status && cause.status < 500) {
        setError(cause.message);
      } else {
        setError("Could not reach sign-in. Check your connection and retry.");
      }
    }
    setBusy(false);
  }

  async function google() {
    setBusy(true);
    setError("");
    try {
      const result = await authClient.signIn.social({
        provider: "google",
        callbackURL: new URL("/auth/complete", window.location.origin).href,
      });
      if (result.error) setError(result.error.message || "Google sign-in failed.");
    } catch {
      setError("Could not connect to Google. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setBusy(true);
    try {
      const result = await authClient.signOut();
      if (result.error) throw new Error();
      window.sessionStorage.removeItem(`twiggy_chat_${accountId}`);
      window.location.replace("/login");
    } catch {
      setError("Could not sign out. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <AppShell>
      <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2 md:gap-6 md:py-6">
        <section className="blush-card flex flex-col justify-between rounded-[34px] border border-[var(--blush-deep)] p-5 md:p-9">
          <div>
            <span className="hidden h-12 w-12 items-center justify-center rounded-full bg-[var(--ink)] text-[var(--sage)] md:inline-flex">
              <UtensilsCrossed className="h-5 w-5" />
            </span>
            <h1 className="font-display text-2xl font-bold leading-tight md:mt-5 md:text-4xl">
              {accountId ? "Your Twiggy account" : signup ? "Join Twiggy Genie" : "Sign in to Twiggy Genie"}
            </h1>
            <p className="mt-3 hidden text-sm leading-relaxed text-[var(--ink-soft)] md:block">
              Save your food preferences, pick up your cart on another device and track your orders.
            </p>
          </div>
          <div className="mt-8 hidden items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 p-4 text-xs leading-relaxed md:flex">
            <ShieldCheck className="h-5 w-5 shrink-0 text-[var(--sage-dark)]" />
            Your diet and allergy preferences stay with your account. Genie asks before placing an order.
          </div>
        </section>

        <section className="cream-card rounded-[34px] p-7 sm:p-9">
          {accountId ? (
            <div className="space-y-5">
              <p className="break-words text-sm">Signed in as <strong>{accountEmail}</strong></p>
              {sessionError ? (
                <button className={primary} onClick={() => window.location.reload()}>Retry connection</button>
              ) : (
                <Link href={profileLoadedFromServer ? "/genie" : "/onboarding"} className={primary}>
                  {profileLoadedFromServer ? "Open Genie" : "Finish setting up your profile"} <ArrowRight size={16} />
                </Link>
              )}
              <button disabled={busy} className={secondary} onClick={signOut}>Sign out</button>
            </div>
          ) : authEnabled ? (
            <>
              <button type="button" disabled={busy} onClick={google} className={secondary}>
                Continue with Google
              </button>
              <div className="my-5 flex items-center gap-3 text-xs text-[var(--muted)]">
                <hr className="flex-1 border-[var(--border)]" />or use email<hr className="flex-1 border-[var(--border)]" />
              </div>
              <form onSubmit={submit} className="space-y-4 text-sm font-semibold">
                {signup && (
                  <label className="motion-enter block">Name
                    <input name="name" autoComplete="name" maxLength={100} required className={input} />
                  </label>
                )}
                <label className="block">Email address
                  <input type="email" name="email" autoComplete="email" required className={input} />
                </label>
                <label className="block">Password
                  <input type="password" name="password" autoComplete={signup ? "new-password" : "current-password"}
                    minLength={signup ? 8 : undefined} placeholder={signup ? "At least 8 characters" : undefined}
                    required className={input} />
                </label>
                <button type="submit" disabled={busy} className={primary}>
                  {busy ? "Connecting…" : signup ? "Create account" : "Sign in"} <ArrowRight size={16} />
                </button>
              </form>
              <p className="mt-5 text-center text-sm">
                {signup ? "Already have an account?" : "New to Twiggy?"}{" "}
                <button disabled={busy} className="font-bold text-[var(--sage-dark)] hover:underline"
                  onClick={() => { setSignup(!signup); setError(""); }}>
                  {signup ? "Sign in" : "Create account"}
                </button>
              </p>
            </>
          ) : (
            <p className="text-sm">Sign-in is unavailable in this preview. You can still explore the local menu and try Genie.</p>
          )}
          {(error || sessionError) && (
            <p role="alert" className="mt-4 rounded-xl bg-[var(--blush)] p-3 text-sm">{error || sessionError}</p>
          )}
          {!accountId && (
            <div className="mt-5 border-t border-[var(--border)] pt-4 text-center">
              <Link href="/genie" className="text-xs font-bold text-[var(--sage-dark)] hover:underline">
                Continue in local preview
              </Link>
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}
