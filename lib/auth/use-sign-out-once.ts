"use client";

import { useRef, useState } from "react";
import { useAuth } from "./auth-context";

/**
 * SETTINGS 2.0: one «Sign out» for the app (the sidebar on wide screens, the profile menu on phones). `shown` only for a
 * signed-in account; `run` is the usual useAuth().signOut(), and a second click — even before the re-render — never signs
 * out twice.
 */
export function useSignOutOnce() {
  const { authState, user, signOut } = useAuth();
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const run = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await signOut();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };
  return { shown: authState === "authenticated" && Boolean(user), busy, run };
}
