/**
 * SYNC-05B step 4: the wire contract of the FUTURE public.sync_bootstrap and public.sync_provision_account (migration
 * 0031, not written yet) and its strict decoders. Contract: docs/sync-05b-eligibility-proposal.md §8, §9, §9.1; the exact
 * JSON shape is fixed in docs/sync-05b-bootstrap-client.md and 0031 must answer exactly this. Anything else is null:
 * a damaged or contradictory answer is refused whole, never repaired and never read as "new", zero or empty.
 */
import { decodeAccountControl, SYNC_SCHEMA_VERSION, type AccountControl } from "../control";
import { ACCOUNT_DOMAINS, type SyncDomain } from "../registry";
import { isProjectKey, isServerCounter, isUserId, SYNC_PROTOCOL_VERSION, type ServerCounter } from "../scope";

export type EligibilityStatus = "new_eligible" | "existing" | "legacy" | "undetermined" | "blocked";
export type CoverageState = "not_implemented" | "unavailable" | "partial" | "complete";
export interface DomainCoverage { readonly domain: SyncDomain; readonly state: CoverageState }

export interface BootstrapAnswer {
  readonly account: string;
  readonly project: string;
  readonly capabilities: readonly string[];
  readonly eligibility: { readonly status: EligibilityStatus; readonly reason: string | null };
  /** present for `existing`; may be present (lifecycle deleted) for `blocked`; absent otherwise */
  readonly control: Readonly<AccountControl> | null;
  /** a server fact about Q4 or "unavailable"; informational only */
  readonly migration: string;
  /** feed head, only for `existing` */
  readonly head: ServerCounter | null;
  /** every account domain exactly once, in registry order */
  readonly coverage: readonly DomainCoverage[];
}

export interface ProvisionAnswer {
  readonly outcome: "provisioned" | "replay";
  readonly lifecycle: Exclude<AccountControl["lifecycle"], "deleted">;
  readonly dataEpoch: ServerCounter;
  readonly controlRevision: ServerCounter;
  readonly audit: "present" | "absent";
  readonly provenance: "rpc" | "other_path" | "concurrent_other_path";
}

const STATUSES: readonly string[] = ["new_eligible", "existing", "legacy", "undetermined", "blocked"];
const COVERAGE: readonly string[] = ["not_implemented", "unavailable", "partial", "complete"];
const LIVE_LIFECYCLES: readonly string[] = ["active", "migration_required", "clean_start_required", "resetting"];
const ANSWER_KEYS = ["account", "project", "protocolVersion", "schemaVersion", "capabilities", "eligibility", "control", "migration",
  "timezonePolicy", "head", "coverage", "snapshot"];
const PROVISION_KEYS = ["outcome", "lifecycle", "dataEpoch", "controlRevision", "audit", "provenance"];
const TOKEN = /^[a-z][a-z0-9_]{0,63}$/;
/** a reason code with an optional source: `writers_enabled`, `server_trace:journal_trades` */
const REASON = /^[a-z][a-z0-9_]{0,63}(:[A-Za-z0-9_.]{1,64})?$/;
const MAX_CAPABILITIES = 64;

const record = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);
const exactKeys = (v: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.prototype.hasOwnProperty.call(v, k));
const isEpoch = (v: unknown): v is ServerCounter => isServerCounter(v) && v !== "0";

function decodeCoverage(input: unknown): readonly DomainCoverage[] | null {
  if (!Array.isArray(input) || input.length !== ACCOUNT_DOMAINS.length) return null;
  const states = new Map<string, CoverageState>();
  for (const v of input) {
    if (!record(v) || !exactKeys(v, ["domain", "state"]) || typeof v.domain !== "string" || states.has(v.domain)
      || typeof v.state !== "string" || !COVERAGE.includes(v.state)) return null;
    states.set(v.domain, v.state as CoverageState);
  }
  const coverage: DomainCoverage[] = [];
  for (const domain of ACCOUNT_DOMAINS) {
    const state = states.get(domain);
    if (!state) return null; // an omitted (or unknown, by the equal length) domain is not "nothing to load"
    coverage.push(Object.freeze({ domain, state }));
  }
  return Object.freeze(coverage);
}

export function decodeBootstrapAnswer(input: unknown): Readonly<BootstrapAnswer> | null {
  if (!record(input) || !exactKeys(input, ANSWER_KEYS) || !isUserId(input.account) || !isProjectKey(input.project)
    || input.protocolVersion !== SYNC_PROTOCOL_VERSION || input.schemaVersion !== SYNC_SCHEMA_VERSION
    || typeof input.migration !== "string" || !TOKEN.test(input.migration) || input.timezonePolicy !== "unavailable"
    || input.snapshot !== null) return null; // no domain has a snapshot in this protocol version
  const caps = input.capabilities;
  if (!Array.isArray(caps) || caps.length > MAX_CAPABILITIES || caps.some((c) => typeof c !== "string" || !TOKEN.test(c))
    || new Set(caps).size !== caps.length) return null;
  const e = input.eligibility;
  if (!record(e) || !exactKeys(e, ["status", "reason"]) || typeof e.status !== "string" || !STATUSES.includes(e.status)
    || !(e.reason === null || (typeof e.reason === "string" && REASON.test(e.reason)))) return null;
  const status = e.status as EligibilityStatus, reason = e.reason as string | null;

  let control: Readonly<AccountControl> | null = null;
  if (input.control !== null) {
    if (!record(input.control) || !exactKeys(input.control, ["dataEpoch", "controlRevision", "lifecycle"]) || !isEpoch(input.control.dataEpoch)) return null;
    control = decodeAccountControl({ ...input.control, account: input.account, project: input.project, protocolVersion: input.protocolVersion, schemaVersion: input.schemaVersion });
    if (!control) return null;
  }
  // the status, the control record and the head must tell one story (§8.1)
  switch (status) {
    case "existing": if (!control || control.lifecycle === "deleted" || reason !== control.lifecycle || !isServerCounter(input.head)) return null; break;
    case "blocked": if (reason !== "deleted" || (control && control.lifecycle !== "deleted") || input.head !== null) return null; break;
    case "new_eligible": if (reason !== null || control || input.head !== null) return null; break;
    default: if (reason === null || control || input.head !== null) return null; // legacy, undetermined
  }
  const coverage = decodeCoverage(input.coverage);
  if (!coverage) return null;
  return Object.freeze({ account: input.account, project: input.project, capabilities: Object.freeze([...(caps as string[])]),
    eligibility: Object.freeze({ status, reason }), control, migration: input.migration, head: input.head as ServerCounter | null, coverage });
}

/** The allowed combinations of §9.1 (A1–A5); an audit is never claimed for a control record another path created. */
export function decodeProvisionAnswer(input: unknown): Readonly<ProvisionAnswer> | null {
  if (!record(input) || !exactKeys(input, PROVISION_KEYS) || typeof input.lifecycle !== "string" || !LIVE_LIFECYCLES.includes(input.lifecycle)
    || !isEpoch(input.dataEpoch) || !isServerCounter(input.controlRevision)) return null;
  const byRpc = input.audit === "present" && input.provenance === "rpc";
  const byOther = input.audit === "absent" && (input.provenance === "other_path" || input.provenance === "concurrent_other_path");
  if (!(input.outcome === "provisioned" ? byRpc && input.lifecycle === "active" : input.outcome === "replay" && (byRpc || byOther))) return null;
  return Object.freeze({ outcome: input.outcome, lifecycle: input.lifecycle, dataEpoch: input.dataEpoch, controlRevision: input.controlRevision,
    audit: input.audit, provenance: input.provenance }) as ProvisionAnswer;
}
