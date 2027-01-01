"use client";
import { useEffect, useState } from "react";

export function useAdminResource<T>(path: string, allowed: boolean, refresh: number) {
  const [data, setData] = useState<{ path: string; value: T } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setData(null); setError(false);
    if (!allowed) return;
    const controller = new AbortController();
    fetch(path, { cache: "no-store", signal: controller.signal }).then(async response => {
      if (!response.ok) throw Error("Unavailable");
      const value = await response.json(); if (!controller.signal.aborted) setData({ path, value });
    }).catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [path, allowed, refresh]);
  return { data: allowed && data?.path === path ? data.value : null, error };
}
