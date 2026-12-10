import type { Follow, ProfileLike, SocialCounts, SocialStorageData } from "./types";

type Parsed = { status: "known"; data: SocialStorageData } |
  { status: "unknown"; reason: "missing" | "version" } | { status: "error"; reason: "corrupt" };
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const id = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const at = (value: unknown): value is string => typeof value === "string" && Number.isFinite(Date.parse(value));
const follow = (value: unknown): value is Follow => object(value) && id(value.followerId) && id(value.followeeId) && at(value.createdAt);
const like = (value: unknown): value is ProfileLike => object(value) && id(value.userId) && id(value.profileId) && at(value.createdAt);

/** Strict read view of the existing v1 record. Does not repair or rewrite historical data. */
export function parseSocial(raw: string | null): Parsed {
  if (raw === null) return { status: "unknown", reason: "missing" };
  try {
    const value: unknown = JSON.parse(raw);
    if (object(value) && typeof value.schemaVersion === "number" && value.schemaVersion > 1) return { status: "unknown", reason: "version" };
    if (!object(value) || value.schemaVersion !== 1 || !Array.isArray(value.follows) || !Array.isArray(value.likes) ||
      !value.follows.every(follow) || !value.likes.every(like)) return { status: "error", reason: "corrupt" };
    return { status: "known", data: value as unknown as SocialStorageData };
  } catch { return { status: "error", reason: "corrupt" }; }
}

/** Count unique saved relations, not duplicate rows; never claim global audience totals. */
export function socialCounts(data: SocialStorageData, profileId: string): SocialCounts {
  return {
    followers: new Set(data.follows.filter(f => f.followeeId === profileId && f.followerId !== profileId).map(f => f.followerId)).size,
    following: new Set(data.follows.filter(f => f.followerId === profileId && f.followeeId !== profileId).map(f => f.followeeId)).size,
    likes: new Set(data.likes.filter(l => l.profileId === profileId && l.userId !== profileId).map(l => l.userId)).size,
  };
}
