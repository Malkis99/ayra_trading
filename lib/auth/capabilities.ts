/**
 * AUTH 2.0 / AUTH-PR1 — what the auth e-mail and the bot check can do here, decided on the SERVER (read at request time
 * from the deployment's environment: the owner switches it in Vercel with a redeploy, no code change) and answered by /api/auth/capabilities. It replaces the old
 * hard-coded EMAIL_SENDING_READY.
 *
 * - `email` — auth letters (sign-up code, «Forgot password», a deletion code) can be sent: the owner sets
 *   AYRA_AUTH_EMAIL=on only after custom SMTP is configured in Supabase and a test letter arrived (supabase/README.md).
 *   It only lets the app OFFER those flows; «code sent» is shown only when the auth server accepted the request.
 * - `captchaSiteKey` — the public Cloudflare Turnstile site key. The widget runs in the browser; the token it gives is
 *   checked by the Supabase Auth server (Bot and Abuse Protection, where the secret lives), never trusted by this app.
 *   No secret is read or sent here.
 * e2e builds (the auth mock, the fake Supabase) always offer the e-mail flows, as before.
 */
export interface AuthCapabilities {
  email: boolean;
  captchaSiteKey: string | null;
}

/**
 * A Turnstile site key's shape (real keys `0x…`, Cloudflare's test keys `1x…`/`2x…`/`3x…`); anything else is ignored.
 * The secret key has the same shape, so only the variable name keeps them apart: the secret belongs in Supabase, never
 * in AYRA_TURNSTILE_SITE_KEY (supabase/README.md).
 */
const SITE_KEY_RE = /^[0-3]x[0-9A-Za-z_-]{16,64}$/;

export function readAuthCapabilities(env: Record<string, string | undefined> = process.env): AuthCapabilities {
  const e2e = env.AYRA_E2E_AUTH_MOCK === "1" || env.NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK === "1" || env.NEXT_PUBLIC_AYRA_E2E_EMAIL_OPEN === "1";
  const key = (env.AYRA_TURNSTILE_SITE_KEY || "").trim();
  return { email: env.AYRA_AUTH_EMAIL === "on" || e2e, captchaSiteKey: SITE_KEY_RE.test(key) ? key : null };
}

/** What the browser assumes until the server answered, or when it cannot: nothing is offered (fail closed). */
export const CLOSED_CAPABILITIES: AuthCapabilities = { email: false, captchaSiteKey: null };
