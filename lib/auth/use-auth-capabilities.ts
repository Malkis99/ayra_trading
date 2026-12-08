"use client";

import { useEffect, useState } from "react";
import { CLOSED_CAPABILITIES, type AuthCapabilities } from "./capabilities";

/** One request per page load, shared by every screen that asks; a failed request is asked again next time. */
let pending: Promise<AuthCapabilities> | null = null;

export function fetchAuthCapabilities(): Promise<AuthCapabilities> {
  pending ??= fetch("/api/auth/capabilities", { cache: "no-store" })
    .then((r) => (r.ok ? r.json() : CLOSED_CAPABILITIES))
    .then((b: Partial<AuthCapabilities>) => ({
      email: b?.email === true,
      captchaSiteKey: typeof b?.captchaSiteKey === "string" ? b.captchaSiteKey : null,
    }))
    .catch(() => {
      pending = null;
      return CLOSED_CAPABILITIES;
    });
  return pending;
}

/** AUTH-PR1: the server's answer (lib/auth/capabilities.ts); until it arrives, nothing is offered. */
export function useAuthCapabilities(): AuthCapabilities & { loaded: boolean } {
  const [caps, setCaps] = useState<AuthCapabilities & { loaded: boolean }>({ ...CLOSED_CAPABILITIES, loaded: false });
  useEffect(() => {
    let alive = true;
    void fetchAuthCapabilities().then((c) => { if (alive) setCaps({ ...c, loaded: true }); });
    return () => { alive = false; };
  }, []);
  return caps;
}

/** Test seam: forget the cached answer. */
export function resetAuthCapabilitiesCache() {
  pending = null;
}
