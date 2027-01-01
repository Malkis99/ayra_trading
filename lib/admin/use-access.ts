"use client";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/auth-context";

export function useAdminAccess() {
  const { authState, isSpaceReady, user } = useAuth();
  const userId = authState === "authenticated" && isSpaceReady && user?.isOwner ? user.id : undefined;
  const [result, setResult] = useState<{ userId: string; allowed: boolean } | null>(null);
  useEffect(() => {
    setResult(null);
    if (!userId) return;
    let request: AbortController | undefined;
    async function check() {
      request?.abort(); const current = new AbortController(); request = current;
      try {
        const response = await fetch("/api/admin/access", { cache: "no-store", signal: current.signal });
        const body = response.ok ? await response.json() : null;
        if (!current.signal.aborted) setResult({ userId: userId!, allowed: body?.allowed === true && body.userId === userId });
      } catch { if (!current.signal.aborted) setResult({ userId: userId!, allowed: false }); }
    }
    void check(); window.addEventListener("focus", check);
    return () => { request?.abort(); window.removeEventListener("focus", check); };
  }, [userId]);
  return { allowed: !!userId && result?.userId === userId && result.allowed, loading: authState === "loading" || (!!userId && result?.userId !== userId), userId };
}
