"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTwiggy } from "@/components/TwiggyProvider";

export default function AuthCompletePage() {
  const { accountId, profileLoadedFromServer, sessionError } = useTwiggy();
  const router = useRouter();

  useEffect(() => {
    if (!accountId || sessionError) {
      router.replace("/login");
    } else {
      router.replace(profileLoadedFromServer ? "/genie" : "/onboarding");
    }
  }, [accountId, profileLoadedFromServer, router, sessionError]);

  return <p role="status" className="m-auto">Opening your account…</p>;
}
