import { AppStorage, buildKey } from "./index";

/** Mutations must distinguish an absent record from an unavailable store, using the canonical account key. */
export function readStorageItemOrThrow(key: string, userIdOverride?: string | null): string | null {
  if (typeof window === "undefined") throw new Error("Device storage is unavailable");
  return localStorage.getItem(buildKey(AppStorage.resolveSpace(userIdOverride), key));
}
