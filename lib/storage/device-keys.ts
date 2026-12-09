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
  // AUTH-PR2: the registration onboarding's own lease (a tab id and a time only)
  "ayra_registration_lease",
  "ayra_auth_event",
  "ayra_space_event",
  "ayra_had_session",
  "ayra_mock_auth_v1",
  // e2e auth mock only (AYRA_E2E_AUTH_MOCK): registered test accounts of the mock sign-in
  "ayra_mock_accounts_v1",
  // e2e builds only: a test asks to see the Journal setup window (lib/journal/setup-window.ts)
  "ayra_e2e_setup_window",
  // Q4.7-Б1: accounts deleted on the server whose space this device must never write again (ids only, the same ids its
  // own keys «ayra:<id>:…» already carry; nothing else). AC-4a: only read now (older devices); never written again
  "ayra_deleted_accounts",
  // older builds: the deleted accounts whose copy was found erased (ids only). AC-4a: neither read nor written — whether a
  // copy is left is always read from the keys and databases themselves; kept here so it stays a device key
  "ayra_deleted_erased",
] as const;

export type DeviceKey = (typeof DEVICE_KEYS)[number];

/**
 * AC-4a, the deletion contract (lib/storage/account-deletion.ts), the id only in each key:
 * `ayra_account_deletion:<id>` = «pending» — this device asked the server and holds no answer (gives no right);
 * `ayra_account_deleted:<id>` = «1» — the server confirmed the deletion (only ever added, never removed or rewritten).
 */
export const ACCOUNT_DELETION_PREFIX = "ayra_account_deletion:";
export const ACCOUNT_DELETED_PREFIX = "ayra_account_deleted:";

const DEVICE_KEYS_SET = new Set<string>(DEVICE_KEYS);

/**
 * Checks if a given key is registered as a device-wide key.
 */
export function isDeviceKey(key: string): boolean {
  return DEVICE_KEYS_SET.has(key) || key.startsWith(ACCOUNT_DELETION_PREFIX) || key.startsWith(ACCOUNT_DELETED_PREFIX);
}
