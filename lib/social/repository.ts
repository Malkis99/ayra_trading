import { AppStorage } from "@/lib/storage";
import { changeSocial, readSocialRaw, SOCIAL_KEY, SocialStorageError } from "@/lib/storage/social";
import { parseSocial, socialCounts } from "./model";
import type { SocialReading, SocialRepository, SocialResult, SocialStorageData } from "./types";

/** A tagged device observation. A missing/corrupt record is never a known zero. */
export function readSocialCounts(owner: string, profileId: string, key = SOCIAL_KEY): SocialReading {
  const tag = { owner, source: "device" as const, authoritative: false as const };
  const source = readSocialRaw(owner, key);
  if (source.status !== "raw") return { ...tag, ...source, counts: null };
  const parsed = parseSocial(source.raw);
  if (parsed.status !== "known") return { ...tag, ...parsed, counts: null };
  return { ...tag, status: "known", counts: socialCounts(parsed.data, profileId), reason: null };
}

class SocialDataError extends Error { constructor(public reason: "corrupt" | "unavailable") { super(reason); } }

/** Existing local v1 API only, bound to one owner. No server authority, profile directory or new persistence schema. */
export class LocalSocialRepository implements SocialRepository {
  constructor(private key = SOCIAL_KEY, private owner = AppStorage.getActiveSpaceId()) {}
  async getCounts(profileId: string) { return readSocialCounts(this.owner, profileId, this.key); }
  private data() {
    const source = readSocialRaw(this.owner, this.key);
    if (source.status !== "raw") throw new SocialDataError("unavailable");
    const parsed = parseSocial(source.raw);
    if (parsed.status !== "known") throw new SocialDataError(parsed.status === "error" ? "corrupt" : "unavailable");
    return parsed.data;
  }
  async listFollowers(profileId: string) {
    const rows = this.data().follows.filter(f => f.followeeId === profileId && f.followerId !== profileId);
    return [...new Map(rows.map(f => [f.followerId, f])).values()];
  }
  async listFollowing(profileId: string) {
    const rows = this.data().follows.filter(f => f.followerId === profileId && f.followeeId !== profileId);
    return [...new Map(rows.map(f => [f.followeeId, f])).values()];
  }
  private mutate<T>(create: boolean, missing: T, apply: (data: SocialStorageData) => { changed: boolean; value: T }) {
    return changeSocial(this.owner, this.key, raw => {
      const parsed = parseSocial(raw);
      if (parsed.status === "unknown" && parsed.reason === "missing" && !create) return { value: missing };
      if (parsed.status !== "known" && !(parsed.status === "unknown" && parsed.reason === "missing" && create))
        throw new SocialDataError(parsed.status === "error" ? "corrupt" : "unavailable");
      const data: SocialStorageData = parsed.status === "known" ? parsed.data : { schemaVersion: 1, follows: [], likes: [] };
      const out = apply(data);
      const next = out.changed ? JSON.stringify(data) : undefined;
      if (next !== undefined && parseSocial(next).status !== "known") throw new SocialDataError("corrupt");
      return { value: out.value, raw: next };
    });
  }
  private async attempt(run: () => Promise<SocialResult>): Promise<SocialResult> {
    try { return await run(); } catch (error) {
      if (error instanceof SocialDataError || error instanceof SocialStorageError) return { ok: false, error: error.reason };
      throw error;
    }
  }
  follow(followerId: string, followeeId: string): Promise<SocialResult> {
    if (followerId === followeeId) return Promise.resolve({ ok: false, error: "self" });
    return this.attempt(() => this.mutate<SocialResult>(true, { ok: false, error: "unavailable" }, data => {
      if (data.follows.some(f => f.followerId === followerId && f.followeeId === followeeId)) return { changed: false, value: { ok: false, error: "duplicate" } };
      data.follows.push({ followerId, followeeId, createdAt: new Date().toISOString() });
      return { changed: true, value: { ok: true } };
    }));
  }
  unfollow(followerId: string, followeeId: string): Promise<void> {
    return this.mutate(false, undefined, data => {
      const next = data.follows.filter(f => !(f.followerId === followerId && f.followeeId === followeeId));
      const changed = next.length !== data.follows.length; data.follows = next;
      return { changed, value: undefined };
    });
  }
  likeProfile(userId: string, profileId: string): Promise<SocialResult> {
    if (userId === profileId) return Promise.resolve({ ok: false, error: "self" });
    return this.attempt(() => this.mutate<SocialResult>(true, { ok: false, error: "unavailable" }, data => {
      if (data.likes.some(l => l.userId === userId && l.profileId === profileId)) return { changed: false, value: { ok: false, error: "duplicate" } };
      data.likes.push({ userId, profileId, createdAt: new Date().toISOString() });
      return { changed: true, value: { ok: true } };
    }));
  }
  unlikeProfile(userId: string, profileId: string): Promise<void> {
    return this.mutate(false, undefined, data => {
      const next = data.likes.filter(l => !(l.userId === userId && l.profileId === profileId));
      const changed = next.length !== data.likes.length; data.likes = next;
      return { changed, value: undefined };
    });
  }
}

/** Id of the profile in the current space: the account id, or "local" for a guest on this device. */
export function localProfileId(userId: string | null | undefined): string {
  return userId || "local";
}

/**
 * Who may see a profile's social counters: the owner always; others only when the profile is public.
 * Pack 15.3 has no extra rule for counters in the 16–17 mode (its message limits apply once messages exist).
 */
export function canSeeSocialCounts(viewerId: string | null | undefined, ownerId: string, visibility: "public" | "hidden" | undefined): boolean {
  if (viewerId && viewerId === ownerId) return true;
  return (visibility ?? "public") === "public";
}

/** Compact counter: "1 085", "24,1 тыс." / "24.1K" (Intl.NumberFormat). */
export function formatSocialCount(n: number, lang: string): string {
  const locale = lang === "ru" ? "ru-RU" : "en-US";
  if (n < 10000) return new Intl.NumberFormat(locale).format(n);
  return new Intl.NumberFormat(locale, { notation: "compact", maximumFractionDigits: 1 }).format(n);
}
