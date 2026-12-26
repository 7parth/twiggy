"use client";

import { useEffect, useState } from "react";

// Keep the last populated panel for its exit transition only. Consumers use
// the live value for actions, so a closing preview cannot authorize checkout.
export function usePresence<T>(value: T | null) {
  const [retained, setRetained] = useState(value);
  if (value !== null && value !== retained) setRetained(value);

  const exiting = value === null && retained !== null;
  useEffect(() => {
    if (!exiting) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setRetained(null), reduced ? 0 : 220);
    return () => window.clearTimeout(timer);
  }, [exiting]);

  return { displayed: value ?? retained, exiting };
}
