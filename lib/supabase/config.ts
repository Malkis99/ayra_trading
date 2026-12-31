export function cleanSupabaseUrl(rawUrl: string): { url: string; truncatedReason: string | null } {
  if (!rawUrl) return { url: "", truncatedReason: null };
  let cleaned = rawUrl.trim().replace(/^['"]+|['"]+$/g, "");
  let truncatedReason: string | null = null;

  try {
    const parsed = new URL(cleaned);
    const origin = parsed.origin;
    if (parsed.pathname && parsed.pathname !== "/") {
      truncatedReason = `Truncated path '${parsed.pathname}' from Supabase URL`;
      cleaned = origin;
    } else if (cleaned.endsWith("/")) {
      truncatedReason = "Trimmed trailing slash from Supabase URL";
      cleaned = origin;
    } else {
      cleaned = origin;
    }
  } catch {
    // Keep as is if invalid URL format
  }

  return { url: cleaned, truncatedReason };
}

export function cleanApiKey(rawKey: string): string {
  if (!rawKey) return "";
  return rawKey.trim().replace(/^['"]+|['"]+$/g, "");
}

export function getSupabaseEnv() {
  const rawUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  const rawAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

  const cleanKey = cleanApiKey(rawAnonKey);
  const { url, truncatedReason } = cleanSupabaseUrl(rawUrl);

  const isConfigured = Boolean(url && cleanKey && url.startsWith("http"));
  return {
    url,
    anonKey: cleanKey,
    isConfigured,
    truncatedReason,
  };
}

function isMockFlagOn(value: string | undefined): boolean {
  return value === "1" || value === "true";
}

function isMockFlagOff(value: string | undefined): boolean {
  return value === "0" || value === "false";
}

function isValidMockFlag(value: string | undefined): boolean {
  return value === undefined || value === "" || isMockFlagOn(value) || isMockFlagOff(value);
}

const ISOLATED_BUILD_FLAG = "NEXT_PUBLIC_AYRA_E2E_ISOLATED_BUILD";

function isIsolatedBuild(): boolean {
  return process.env[ISOLATED_BUILD_FLAG] === "1";
}

export function isE2EMockEnabled(): boolean {
  const serverFlag = process.env.AYRA_E2E_AUTH_MOCK;
  const clientFlag = process.env.NEXT_PUBLIC_AYRA_E2E_AUTH_MOCK;
  const isolatedBuild = isIsolatedBuild();

  // Real production rejects the mock regardless of CI or flags: a Vercel production deployment
  // and any other NODE_ENV=production host. The isolated Playwright build is separated by an
  // explicit build flag, never by CI or by the absence of VERCEL_ENV.
  if (process.env.VERCEL_ENV === "production") return false;
  if (process.env.NODE_ENV === "production" && !isolatedBuild) return false;

  if (!isValidMockFlag(serverFlag) || !isValidMockFlag(clientFlag)) return false;
  const serverOn = isMockFlagOn(serverFlag);
  const clientOn = isMockFlagOn(clientFlag);
  const serverOff = isMockFlagOff(serverFlag);
  const clientOff = isMockFlagOff(clientFlag);

  // Strict agreement: an explicit on/off conflict disables the mock.
  if ((serverOn && clientOff) || (clientOn && serverOff)) return false;

  // Isolated Playwright build: the harness may request a single flag; an explicit off still disables.
  if (isolatedBuild) {
    if (!serverOn && !clientOn) return false;
    if (typeof window !== "undefined") {
      return Boolean((window as unknown as { __AYRA_E2E_AUTH_MOCK__?: unknown }).__AYRA_E2E_AUTH_MOCK__);
    }
    return serverOn || clientOn;
  }

  // Legacy unit tests run with NODE_ENV=test and toggle one trigger at a time.
  // Next.js production never runs with this environment value.
  if (process.env.NODE_ENV === "test") {
    if (serverOff || clientOff) return false;
    if (typeof window !== "undefined") {
      const hasSwitcher = "__AYRA_E2E_AUTH_MOCK__" in window;
      const switcherOn =
        hasSwitcher &&
        Boolean((window as unknown as { __AYRA_E2E_AUTH_MOCK__?: unknown }).__AYRA_E2E_AUTH_MOCK__);
      if (hasSwitcher && !switcherOn && (serverOn || clientOn)) return false;
      return serverOn || clientOn || switcherOn;
    }
    return serverOn || clientOn;
  }

  // Strict agreement: both flags on, and in the browser the per-tab client switcher on.
  if (!serverOn || !clientOn) return false;
  if (typeof window !== "undefined") {
    return Boolean((window as unknown as { __AYRA_E2E_AUTH_MOCK__?: unknown }).__AYRA_E2E_AUTH_MOCK__);
  }
  return true;
}
