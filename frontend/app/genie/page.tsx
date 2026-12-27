"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChefHat,
  CheckCircle2,
  ChevronDown,
  Clock,
  Loader2,
  RefreshCw,
  Send,
  ShieldAlert,
  SquarePen,
  Terminal,
  XCircle,
} from "lucide-react";
import clsx from "clsx";
import { AppShell } from "@/components/AppShell";
import { DietDot, SpiceMeter } from "@/components/Badges";
import { CartPanel } from "@/components/CartPanel";
import { OrderStepper } from "@/components/OrderStepper";
import { useTwiggy } from "@/components/TwiggyProvider";
import { formatAllergen, formatRupees, TOOL_LABELS } from "@/lib/constants";
import type { ChatMessage } from "@/lib/types";

const STARTER_PROMPTS = [
  "Order spicy Kadai Paneer under ₹300",
  "Something mild and Jain-friendly in 25 minutes",
  "Suggest a dosa with no peanuts",
  "Show my cart",
];

function ToolTrace({ tools }: { tools: NonNullable<ChatMessage["tools"]> }) {
  const [open, setOpen] = useState(false);
  if (!tools.length) return null;
  const anyRunning = tools.some((t) => t.status === "running");
  const anyError = tools.some((t) => t.status === "error");

  return (
    <div className="mb-2.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full bg-[var(--bg-soft)] px-3 py-1 text-[11px] font-semibold text-[var(--muted)] border border-[var(--border)] transition hover:text-[var(--ink)] cursor-pointer"
      >
        {anyRunning ? (
          <Loader2 className="h-3 w-3 animate-spin text-[var(--apricot)]" />
        ) : anyError ? (
          <XCircle className="h-3 w-3 text-[var(--danger)]" />
        ) : (
          <Terminal className="h-3 w-3 text-[var(--sage-dark)]" />
        )}
        <span className="tabular-nums">
          {tools.length} MCP {tools.length === 1 ? "tool" : "tools"}
        </span>
        <ChevronDown className={clsx("h-3 w-3 transition-transform", open && "rotate-180")} />
      </button>

      <div className="motion-collapse" inert={!open}>
        <div className="overflow-hidden">
          <ul className="mt-2 space-y-1.5 rounded-2xl border border-[var(--border)] bg-[var(--bg)]/80 p-3 text-xs">
            {tools.map((tool) => (
              <li key={tool.id} className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {tool.status === "running" && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--apricot)]" />
                  )}
                  {tool.status === "success" && (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[var(--sage-dark)]" />
                  )}
                  {tool.status === "error" && (
                    <XCircle className="h-3.5 w-3.5 text-[var(--danger)]" />
                  )}
                  <span className="font-semibold text-[var(--ink)]">
                    {TOOL_LABELS[tool.name] ?? tool.name}
                  </span>
                </div>
                <code className="rounded bg-[var(--surface)] px-1.5 py-0.5 text-[10px] text-[var(--muted)] border border-[var(--border)]">
                  {tool.name}
                </code>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function PreviewCard({
  preview,
  disabled,
  onApprove,
  onCancel,
}: {
  preview: NonNullable<ChatMessage["preview"]>;
  disabled: boolean;
  onApprove: () => void;
  onCancel: () => void;
}) {
  const [secondsLeft, setSecondsLeft] = useState(() =>
    Math.max(
      0,
      Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)
    )
  );

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSecondsLeft(
        Math.max(
          0,
          Math.floor((new Date(preview.expires_at).getTime() - Date.now()) / 1000)
        )
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [preview.expires_at]);

  const expired = secondsLeft === 0;
  const highValue = preview.cart.total > 2000;

  return (
    <div
      className={clsx(
        "mt-3 rounded-[24px] border p-4",
        preview.again || highValue
          ? "border-[var(--danger)]/35 bg-[#FFF4F1]"
          : "border-[var(--blush-deep)] bg-[var(--blush)]/45"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--sage-dark)]">
          {preview.again ? (
            <>
              <ShieldAlert className="h-3.5 w-3.5 text-[var(--danger)]" />
              <span className="text-[var(--danger)]">Second confirmation required</span>
            </>
          ) : (
            "Order preview, waiting for yes"
          )}
        </span>
        <span
          className={clsx(
            "text-[11px] font-bold tabular-nums",
            expired ? "text-[var(--danger)]" : "text-[var(--muted)]"
          )}
        >
          {expired
            ? "Expired"
            : `${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`}
        </span>
      </div>

      <ul className="mt-3 space-y-1.5 rounded-2xl bg-[var(--surface)] p-3 text-xs border border-[var(--border)]">
        {preview.cart.items.map((item) => (
          <li key={item.dish_id} className="flex items-center justify-between gap-2">
            <span className="font-medium text-[var(--ink-soft)]">
              {item.quantity} × {item.name}
            </span>
            <span className="font-bold text-[var(--ink)] tabular-nums">
              {formatRupees(item.unit_price * item.quantity)}
            </span>
          </li>
        ))}
        <li className="flex items-center justify-between border-t border-[var(--border)] pt-2 font-bold text-sm">
          <span className="inline-flex items-center gap-1 text-[var(--muted)] text-xs font-semibold">
            <Clock className="h-3 w-3" /> {preview.cart.eta_minutes} min ETA
          </span>
          <span className="font-display text-xl text-[var(--ink)] tabular-nums">
            {formatRupees(preview.cart.total)}
          </span>
        </li>
      </ul>

      {(preview.cart.over_budget || highValue) && (
        <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-[var(--honey-tint)] px-3 py-2 text-[11px] font-semibold text-[#7A4F0A]">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {highValue
            ? "Total exceeds ₹2,000. Explicit second confirmation is enforced in code."
            : "This cart exceeds your default profile budget."}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={onApprove}
          disabled={disabled || expired}
          className="btn-sage flex-1 rounded-full px-4 py-2.5 text-xs font-extrabold cursor-pointer"
        >
          {preview.again
            ? "Confirm again & place order"
            : "Confirm & place order"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={disabled}
          className="btn-outline-ink rounded-full px-4 py-2.5 text-xs font-bold cursor-pointer"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function GeniePage() {
  const {
    messages,
    isStreaming,
    sendChatMessage,
    startNewChat,
    refreshAll,
    mode,
    profile,
  } = useTwiggy();

  const [input, setInput] = useState("");
  const feed = useRef<HTMLDivElement>(null);
  const following = useRef(true);
  const lastScroll = useRef(0);

  useEffect(() => {
    const el = feed.current;
    if (!el || !following.current) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ top: el.scrollHeight, behavior: reduced ? "instant" : "smooth" });
  }, [messages.length, isStreaming]);

  const submit = async (text?: string) => {
    const payload = (text ?? input).trim();
    if (!payload || isStreaming) return;
    following.current = true;
    if (!text) setInput("");
    await sendChatMessage(payload);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <AppShell>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Main Genie Chat Column */}
        <section className="flex h-[calc(100svh-8rem)] min-h-[32rem] flex-col overflow-hidden rounded-[32px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
          {/* Chat Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)]/55 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--sage)] text-[#10241A] shadow-xs">
                <ChefHat className="h-5 w-5" />
              </div>
              <div>
                <h1 className="font-display text-xl font-bold leading-none text-[var(--ink)]">
                  Genie Assistant
                </h1>
                <p className="mt-1 text-xs text-[var(--muted)]">
                  {mode === "live" ? (
                    "Signed in · 8 MCP tools"
                  ) : (
                    <>
                      Local dataset sandbox ·{" "}
                      <Link
                        href="/login"
                        className="font-semibold text-[var(--sage-dark)] underline underline-offset-2"
                      >
                        connect live LLM &amp; MCP
                      </Link>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {mode === "live" && (
                <button
                  type="button"
                  onClick={refreshAll}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)] hover:bg-[var(--bg-soft)] cursor-pointer"
                >
                  <RefreshCw className="h-3 w-3" />
                  Sync
                </button>
              )}
              <button
                type="button"
                onClick={startNewChat}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--blush)]/60 cursor-pointer"
              >
                <SquarePen className="h-3.5 w-3.5" />
                New chat
              </button>
            </div>
          </div>

          {/* Active safety strip */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border)] bg-[var(--bg)]/35 px-5 py-2 text-[11px] font-semibold text-[var(--muted)]">
            <span>Active guardrails:</span>
            <span className="rounded-full bg-[var(--sage-tint)] px-2 py-0.5 text-[var(--sage-dark)]">
              {profile.diet}
            </span>
            <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 border border-[var(--border)]">
              {profile.city}
            </span>
            <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 border border-[var(--border)] tabular-nums">
              Default {formatRupees(profile.budget)}
            </span>
            {profile.allergens.map((a) => (
              <span
                key={a}
                className="rounded-full bg-[var(--danger-tint)] px-2 py-0.5 text-[var(--danger)]"
              >
                No {formatAllergen(a)}
              </span>
            ))}
          </div>

          {/* Messages Feed */}
          <div
            ref={feed}
            onScroll={({ currentTarget: el }) => {
              const nearEnd = el.scrollHeight - el.clientHeight - el.scrollTop < 64;
              if (nearEnd || el.scrollTop < lastScroll.current) following.current = nearEnd;
              lastScroll.current = el.scrollTop;
            }}
            className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-6"
          >
            {messages.length <= 1 && (
              <div className="rounded-[26px] bg-[var(--blush)]/45 p-5 border border-[var(--blush-deep)]/60">
                <p className="text-xs font-semibold text-[var(--muted)]">
                  Try asking
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => submit(prompt)}
                      className="rounded-full border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] transition hover:border-[var(--sage-dark)] hover:bg-[var(--sage-tint)] cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={clsx(
                  "motion-enter flex",
                  msg.role === "user" ? "justify-end" : "justify-start"
                )}
              >
                <div
                  className={clsx(
                    "max-w-[92%] sm:max-w-[82%]",
                    msg.role === "user"
                      ? "rounded-[24px] rounded-br-md bg-[var(--ink)] px-4 py-3 text-sm font-medium text-[var(--bg)] shadow-xs"
                      : "w-full rounded-[26px] rounded-bl-md border border-[var(--border)] bg-[var(--bg)]/60 px-4 py-3.5 text-sm text-[var(--ink)]"
                  )}
                >
                  {msg.role === "assistant" && msg.tools && (
                    <ToolTrace tools={msg.tools} />
                  )}

                  {msg.text ? (
                    <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                  ) : msg.streaming ? (
                    <span className="inline-flex items-center gap-2 text-xs font-medium text-[var(--muted)]">
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--apricot)]" />
                      Thinking safely…
                    </span>
                  ) : null}

                  {/* Suggestion inline card(s) */}
                  {(msg.suggestions?.length ? msg.suggestions : msg.suggestion ? [msg.suggestion] : []).length > 0 && (
                    <div className="mt-3 space-y-2.5">
                      {(msg.suggestions?.length ? msg.suggestions : msg.suggestion ? [msg.suggestion] : []).map((item, idx) => (
                        <div
                          key={`${item.dish.id}-${idx}`}
                          className="blush-card-soft flex flex-wrap items-center justify-between gap-3 rounded-[22px] border border-[var(--blush-deep)] p-3.5"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <DietDot
                                vegType={item.dish.veg_type}
                                jainFriendly={item.dish.jain_friendly}
                              />
                              <p className="truncate text-sm font-bold text-[var(--ink)]">
                                {msg.suggestions && msg.suggestions.length > 1
                                  ? `${idx + 1}. ${item.dish.name}`
                                  : item.dish.name}
                              </p>
                            </div>
                            <p className="mt-0.5 text-xs text-[var(--muted)]">
                              {item.restaurant} ·{" "}
                              <span className="tabular-nums">
                                {formatRupees(item.dish.price)} ·{" "}
                                {item.dish.eta_minutes} min
                              </span>
                            </p>
                            <div className="mt-1.5 flex items-center gap-2">
                              <SpiceMeter level={item.dish.spice_level} />
                              <span className="rounded-full bg-[var(--sage-tint)] px-2 py-0.5 text-[10px] font-bold text-[var(--sage-dark)]">
                                Safe match
                              </span>
                            </div>
                          </div>
                          {msg === messages[messages.length - 1] && msg.kind === "suggestion" && (
                            <button
                              type="button"
                              onClick={() =>
                                submit(
                                  msg.suggestions && msg.suggestions.length > 1
                                    ? `add #${idx + 1}`
                                    : "add that"
                                )
                              }
                              disabled={isStreaming}
                              className="btn-sage rounded-full px-4 py-2 text-xs font-extrabold cursor-pointer"
                            >
                              {msg.suggestions && msg.suggestions.length > 1
                                ? "Add"
                                : "Add that"}
                            </button>
                          )}
                        </div>
                      ))}
                      {msg === messages[messages.length - 1] && msg.kind === "suggestion" && msg.hasMoreSuggestions && (
                        <button
                          type="button"
                          onClick={() => submit("more")}
                          disabled={isStreaming}
                          className="btn-outline-ink rounded-full px-4 py-1.5 text-xs font-bold cursor-pointer"
                        >
                          Show more options
                        </button>
                      )}
                    </div>
                  )}

                  {/* Preview confirmation card (only sends standalone "yes" / "no") */}
                  {msg.preview && (
                    <PreviewCard
                      preview={msg.preview}
                      disabled={isStreaming}
                      onApprove={() => submit("yes")}
                      onCancel={() => submit("no")}
                    />
                  )}

                  {/* Inline order status card */}
                  {msg.order && (
                    <div className="mt-3 rounded-[22px] border border-[var(--border)] bg-[var(--surface)] p-4">
                      <div className="mb-3 flex items-center justify-between gap-2">
                        <p className="text-xs font-bold text-[var(--ink)] tabular-nums">
                          Order · {formatRupees(msg.order.total)}
                        </p>
                        <Link
                          href="/orders"
                          className="text-xs font-bold text-[var(--sage-dark)] hover:underline"
                        >
                          View receipt
                        </Link>
                      </div>
                      <OrderStepper order={msg.order} compact />
                    </div>
                  )}

                  {msg.role === "assistant" && msg.providerLabel && (
                    <p className="mt-2 text-[11px] font-medium text-[var(--muted)]">
                      {msg.providerLabel}
                    </p>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="border-t border-[var(--border)] bg-[var(--bg)]/55 p-4"
          >
            <div className="flex items-end gap-2.5 rounded-[26px] border border-[var(--border-strong)] bg-[var(--surface)] p-2 pl-2.5 focus-within:border-[var(--sage-dark)]">
              <textarea
                rows={1}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                aria-label="Message Genie"
                placeholder="Ask Genie, e.g. 'make it two' or 'swap for something less spicy'"
                className="max-h-28 flex-1 resize-none rounded-2xl bg-transparent px-2 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--sage-dark)]"
                disabled={isStreaming}
              />
              <button
                type="submit"
                disabled={!input.trim() || isStreaming}
                className="btn-sage flex h-10 w-10 shrink-0 items-center justify-center rounded-full cursor-pointer"
                aria-label="Send message"
              >
                {isStreaming ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </button>
            </div>
            <p className="mt-2 px-2 text-[11px] text-[var(--muted)]">
              Multi-turn edits supported: &ldquo;make it two&rdquo;, &ldquo;swap for something less spicy&rdquo;, &ldquo;yes&rdquo;, &ldquo;track my order&rdquo;.
            </p>
          </form>
        </section>

        {/* Sticky Live Cart Panel */}
        <aside className="hidden lg:block">
          <div className="sticky top-22">
            <CartPanel onPreviewInChat={() => submit("preview my order")} />
          </div>
        </aside>
      </div>
    </AppShell>
  );
}
