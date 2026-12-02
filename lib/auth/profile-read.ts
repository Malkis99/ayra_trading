/**
 * One read of the profile row for the first moments of a sign-in (PERF-04).
 *
 * A page load of a signed-in account asks for the profile three times for the very same session: the initial
 * `getSession`, the SDK's `INITIAL_SESSION`, and the `SIGNED_IN` it sends when it restores the stored session. They share
 * one request: a read of the same account in the same sign-in generation (lib/auth/auth-generation.ts) that is still on its
 * way, or that was answered successfully less than PROFILE_SHARE_MS ago.
 *
 * Never shared: another account, a sign-out or a new sign-in (another generation); a failed read once it has ended; a
 * read without a generation — a refreshed token, an updated user, another tab's sign-in, an explicit refresh or the read
 * after a save (lib/auth/auth-context.tsx gives a generation only for the three restoring events) —, which also drops
 * what was kept so no older answer is handed out after it. Nothing outlives the provider that holds it.
 */

export type ProfileAnswer = {
  data: unknown;
  error: { code?: string | null; message?: string | null } | null;
  status: number | null;
};

export const PROFILE_SHARE_MS = 5000;

type Entry = { key: string; read: Promise<ProfileAnswer>; doneAt: number | null };

export class SharedProfileRead {
  private last: Entry | null = null;

  constructor(private readonly now: () => number = Date.now) {}

  read(userId: string, generation: number | undefined, fetch: () => Promise<ProfileAnswer>): Promise<ProfileAnswer> {
    if (generation === undefined) {
      this.last = null;
      return fetch();
    }
    const key = `${generation}:${userId}`;
    const last = this.last;
    if (last && last.key === key && (last.doneAt === null || this.now() - last.doneAt < PROFILE_SHARE_MS)) return last.read;
    const entry: Entry = { key, read: fetch(), doneAt: null };
    this.last = entry;
    const drop = () => {
      if (this.last === entry) this.last = null;
    };
    entry.read.then((answer) => {
      if (answer.error) drop();
      else entry.doneAt = this.now();
    }, drop);
    return entry.read;
  }
}
