import { createHash, timingSafeEqual } from "node:crypto";

/** Fixed-length SHA-256 digests compared in constant time: the time taken says nothing about the secret or its length. */
export function sameSecret(given: string, expected: string): boolean {
  if (!expected) return false;
  return timingSafeEqual(createHash("sha256").update(given, "utf8").digest(), createHash("sha256").update(expected, "utf8").digest());
}
