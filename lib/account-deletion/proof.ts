/**
 * F2-B: how the person proves it is them before the deletion starts (the server accepts a password checked by the auth
 * server, or a one-time code it e-mails — lib/account-deletion/handler.ts). The code needs auth letters
 * (the server's AYRA_AUTH_EMAIL, lib/auth/capabilities.ts): where they cannot be sent, an account without a password first sets one (Settings →
 * «Create a password», no letter needed) — never a code that cannot arrive.
 */
export type DeletionProofMode = "password" | "code" | "set_password";

export function deletionProof(hasPassword: boolean, emailOpen: boolean): { initial: DeletionProofMode; canSwitch: boolean } {
  if (hasPassword) return { initial: "password", canSwitch: emailOpen };
  return emailOpen ? { initial: "code", canSwitch: false } : { initial: "set_password", canSwitch: false };
}
