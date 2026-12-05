/**
 * Device-wide keys list (lib/storage/device-keys.ts).
 * These keys are stored unprefixed and shared across the device/browser session.
 * They MUST NOT contain user personal data, emails, tokens, game state, journal data, onboarding, or attachments.
 */

export const DEVICE_KEYS = [
  "ayra_lang",
  "ayra_guest_dismissed",
  "ayra_guest_banner_dismissed",
  "ayra_awakening_lease",
  "ayra_auth_event",
  "ayra_space_event",
  "ayra_had_session",
  "ayra_mock_auth_v1",
  // e2e auth mock only (AYRA_E2E_AUTH_MOCK): registered test accounts of the mock sign-in
  "ayra_mock_accounts_v1",
  // e2e builds only: a test asks to see the Journal setup window (lib/journal/setup-window.ts)
  "ayra_e2e_setup_window",
  // Q4.7-Б1: accounts deleted on the server whose space this device must never write again (ids only, the same ids its
  // own keys «ayra:<id>:…» already carry; nothing else)
  "ayra_deleted_accounts",
  // of those, the ones whose copy this device erased completely or found absent (ids only), so it is not looked for again
  "ayra_deleted_erased",
] as const;

export type DeviceKey = (typeof DEVICE_KEYS)[number];

/**
 * AC-4a: one key per account whose deletion this device asked the server for (`ayra_account_deletion:<id>`, the id only):
 * «pending» before the request, «deleted» once the server confirmed it (lib/storage/index.ts, reserveAccountDeletion).
 */
export const ACCOUNT_DELETION_PREFIX = "ayra_account_deletion:";

const DEVICE_KEYS_SET = new Set<string>(DEVICE_KEYS);

/**
 * Checks if a given key is registered as a device-wide key.
 */
export function isDeviceKey(key: string): boolean {
  return DEVICE_KEYS_SET.has(key) || key.startsWith(ACCOUNT_DELETION_PREFIX);
}
