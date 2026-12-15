// SYNC-03A request hash v1, numbers (docs/sync-request-hash-v1.md §2): the JS side of the JS ↔ PostgreSQL parity check.
// Prints a JSON array of [wire, expected] pairs: wire = JSON.stringify(value) (what a compliant client sends for the value
// it hashed), expected = the client's canonical form (String of a safe integer) or "REJECT" (Number.isSafeInteger false).
// The server must reach the same decision on the exact value of each wire text (pg_temp.check_number_parity).
// Deterministic: a fixed seed, so PGlite and PostgreSQL 16 check the same values.  node scripts/sync-number-parity.mjs [count]
const count = Math.max(Number(process.argv[2] ?? 5000), 0);
const values = [0, -0, 1, -1, 2 ** 53 - 1, -(2 ** 53 - 1), 2 ** 53, -(2 ** 53), 2 ** 53 + 2, 2 ** 52, 2 ** 52 + 1, 2 ** 52 - 0.5,
  1e15, 1e16, 1e21, 1e-7, 0.1, 1.5, -1.5, 4503599627370497.5, 4503599627370498, 9007199254740990.5, Number.MIN_VALUE, -Number.MIN_VALUE,
  Number.MAX_VALUE, Number.EPSILON, 123456789, 0.5, 2.5, -0.000001];
let seed = 12345;
const next = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
while (values.length < count) {
  const k = next();
  values.push(
    k < 0.3 ? Math.floor((next() * 2 - 1) * 2 ** 53) // safe integers of every size
      : k < 0.45 ? Math.floor((next() * 2 - 1) * 1e6) // small integers
        : k < 0.65 ? (next() - 0.5) * 10 ** Math.floor(next() * 40 - 20) // fractions and huge values
          : k < 0.8 ? Math.round(next() * 2 ** 53) + (next() < 0.5 ? 0.5 : 0) // around the safe bound, halves included
            : k < 0.9 ? 2 ** 52 + Math.floor(next() * 2 ** 52) // the last binade of safe integers
              : (next() < 0.5 ? -1 : 1) * 2 ** (53 + Math.floor(next() * 20)) * (1 + next()), // beyond the safe range
  );
}
const pairs = values.map((v) => [JSON.stringify(v), Number.isSafeInteger(v) ? String(v === 0 ? 0 : v) : "REJECT"]);
process.stdout.write(JSON.stringify(pairs));
