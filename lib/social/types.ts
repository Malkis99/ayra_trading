/**
 * Social data of profiles (spec v1.2: free follows only, profile likes). Minimal model until Community (S10):
 * Device records only. There is currently no server social counter or profile directory.
 */
export interface Follow {
  followerId: string;
  followeeId: string;
  createdAt: string; // ISO
}

export interface ProfileLike {
  userId: string;
  profileId: string;
  createdAt: string; // ISO
}

export interface SocialCounts {
  followers: number;
  following: number;
  likes: number;
}

export interface SocialStorageData { schemaVersion: 1; follows: Follow[]; likes: ProfileLike[] }
export type SocialReading = {
  owner: string; source: "device"; authoritative: false;
} & ({ status: "known"; counts: SocialCounts; reason: null } | {
  status: "unknown" | "unavailable" | "error";
  counts: null;
  reason: "missing" | "version" | "corrupt" | "storage" | "owner" | "deleted";
});
export type SocialError = "self" | "duplicate" | "unavailable" | "stale" | "busy" | "corrupt";
export type SocialResult = { ok: true } | { ok: false; error: SocialError };

export interface SocialRepository {
  getCounts(profileId: string): Promise<SocialReading>;
  listFollowers(profileId: string): Promise<Follow[]>;
  listFollowing(profileId: string): Promise<Follow[]>;
  /** Following yourself is impossible. */
  follow(followerId: string, followeeId: string): Promise<SocialResult>;
  unfollow(followerId: string, followeeId: string): Promise<void>;
  /** Liking your own profile is impossible. */
  likeProfile(userId: string, profileId: string): Promise<SocialResult>;
  unlikeProfile(userId: string, profileId: string): Promise<void>;
}
