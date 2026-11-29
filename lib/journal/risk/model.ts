import type { RiskAssignment, RiskBundle, RiskRule, RiskSystem, RiskVersion } from "./types";
import { RISK_KINDS, manualKind, numberKind, riskCategory } from "./types";
import { jsonbTextLength } from "../cloud/records";
import { JOURNAL_CLOUD_MAX_RECORD_BYTES } from "../cloud/config";

export class RiskError extends Error {
  constructor(public readonly code: "invalid" | "conflict" | "storage" | "scope" | "newer" | "tooLarge" | "missing" | "historical") { super(code); }
}
const object = (raw: unknown): raw is Record<string, unknown> => !!raw && typeof raw === "object" && !Array.isArray(raw);
const text = (raw: unknown): raw is string => typeof raw === "string" && raw.trim().length > 0;
const date = (raw: unknown): raw is string => typeof raw === "string" && Number.isFinite(Date.parse(raw));
const unique = (ids: string[]) => new Set(ids).size === ids.length;
export function validateRiskRule(raw: unknown): asserts raw is RiskRule {
  if (!object(raw) || !text(raw.id) || typeof raw.name !== "string" || typeof raw.description !== "string" || typeof raw.enabled !== "boolean" || !RISK_KINDS.includes(raw.kind as RiskRule["kind"]) || !["automatic", "manual"].includes(String(raw.mode)) || !["warn", "record", "review", "confirm"].includes(String(raw.reaction))) throw new RiskError("invalid");
  const rule = raw as RiskRule;
  if ((rule.kind === "custom" ? !["discipline", "strategy"].includes(rule.category) || !text(rule.name) : rule.category !== riskCategory(rule.kind)) || (manualKind(rule.kind) && rule.mode !== "manual")) throw new RiskError("invalid");
  if (numberKind(rule.kind) && (!Number.isFinite(rule.value) || Number(rule.value) < 0)) throw new RiskError("invalid");
  if (["dailyTrades", "openPositions", "lossStreak", "lossStop"].includes(rule.kind) && !Number.isSafeInteger(rule.value)) throw new RiskError("invalid");
  if (["dailyTrades", "openPositions", "lossStreak", "lossStop"].includes(rule.kind) && rule.unit!=="count") throw new RiskError("invalid");
  if ((rule.kind==="minRR"&&rule.unit!=="ratio")||(rule.kind==="pauseAfterSL"&&rule.unit!=="minutes"))throw new RiskError("invalid");
  if (["tradeRisk", "instrumentRisk"].includes(rule.kind) && rule.unit !== "money" && rule.unit !== "percent") throw new RiskError("invalid");
  if (["dailyRisk", "weeklyRisk", "openRisk", "drawdown", "exposure"].includes(rule.kind) && rule.unit !== "money") throw new RiskError("invalid");
  for (const field of ["sessions", "scopeSessions"] as const) if (rule[field] && (!Array.isArray(rule[field]) || !rule[field]!.every(value => ["asia", "london", "newyork", "overlap", "other"].includes(value)) || !unique(rule[field]!))) throw new RiskError("invalid");
  if (rule.kind === "sessions" && !rule.sessions?.length) throw new RiskError("invalid");
  if (rule.kind === "weekdays" && (!Array.isArray(rule.weekdays) || !rule.weekdays.length || !rule.weekdays.every(value => Number.isInteger(value) && value >= 0 && value <= 6))) throw new RiskError("invalid");
  if (rule.kind === "strategy" && (!Array.isArray(rule.strategyIds) || !rule.strategyIds.length || !rule.strategyIds.every(text))) throw new RiskError("invalid");
  if (rule.kind === "instrumentRisk" && !text(rule.instrument)) throw new RiskError("invalid");
}
export function parseRiskBundle(raw: unknown): RiskBundle {
  if (!object(raw)) throw new RiskError("invalid");
  if (typeof raw.schemaVersion === "number" && raw.schemaVersion > 1) throw new RiskError("newer");
  if (raw.schemaVersion !== 1 || !Number.isSafeInteger(raw.revision) || Number(raw.revision) < 0 || !Array.isArray(raw.systems) || !Array.isArray(raw.assignments) || !Array.isArray(raw.receipts)) throw new RiskError("invalid");
  const bundle = raw as unknown as RiskBundle;
  const versions = new Map<string, RiskVersion>();
  for (const system of bundle.systems) {
    if (!object(system) || !text(system.id) || !text(system.name) || typeof system.description !== "string" || typeof system.template !== "boolean" || (system.archivedAt !== null && !date(system.archivedAt)) || !Array.isArray(system.versions) || !system.versions.length) throw new RiskError("invalid");
    let number = 0;
    for (const version of system.versions) {
      if (!object(version) || !text(version.id) || version.systemId !== system.id || !Number.isSafeInteger(version.number) || version.number <= number || versions.has(version.id) || !date(version.createdAt) || !text(version.name) || typeof version.description !== "string" || !Array.isArray(version.rules)) throw new RiskError("invalid");
      number = version.number;
      version.rules.forEach(validateRiskRule);
      if (!unique(version.rules.map(rule => rule.id))) throw new RiskError("invalid");
      versions.set(version.id, version);
    }
  }
  for (const assignment of bundle.assignments) {
    if (!object(assignment) || !text(assignment.id) || !text(assignment.accountId) || !date(assignment.effectiveAt) || !Number.isSafeInteger(assignment.sequence) || assignment.sequence < 1 || (assignment.versionId === null ? assignment.systemId !== null : versions.get(assignment.versionId)?.systemId !== assignment.systemId)) throw new RiskError("invalid");
  }
  const assignments = new Map(bundle.assignments.map(row => [row.id, row]));
  if(bundle.days!==undefined&&!Array.isArray(bundle.days))throw new RiskError("invalid");
  for(const day of bundle.days??[]){
    if(!object(day)||!text(day.id)||!text(day.accountId)||!text(day.timezone)||!text(day.currency)||!/^\d{4}-\d{2}-\d{2}$/.test(day.date)||!date(day.effectiveAt)||!Number.isSafeInteger(day.sequence)||day.sequence<1||!object(day.overrides))throw new RiskError("invalid");
    try{if(new Date(day.date+"T12:00:00Z").toISOString().slice(0,10)!==day.date)throw new Error();new Intl.DateTimeFormat("en",{timeZone:day.timezone}).format(new Date());}catch{throw new RiskError("invalid");}
    const assignment=assignments.get(day.assignmentId),version=versions.get(day.versionId);
    if(!assignment||assignment.accountId!==day.accountId||assignment.versionId!==day.versionId||!version||Date.parse(assignment.effectiveAt)>Date.parse(day.effectiveAt))throw new RiskError("invalid");
    for(const [id,cap]of Object.entries(day.overrides)){
      const rule=version.rules.find(rule=>rule.id===id);
      if(!rule||!rule.enabled||rule.mode!=="automatic"||!["tradeRisk","dailyRisk","dailyTrades","minRR"].includes(rule.kind)||!object(cap)||cap.unit!==rule.unit||typeof cap.value!=="number"||!Number.isFinite(cap.value)||cap.value<0||cap.value>Number.MAX_SAFE_INTEGER||(rule.kind==="dailyTrades"&&!Number.isSafeInteger(cap.value))||(rule.kind==="minRR"?cap.value<rule.value!:cap.value>rule.value!))throw new RiskError("invalid");
    }
  }
  for(const day of bundle.days??[])if(day.copiedFrom){const source=bundle.days?.find(row=>row.id===day.copiedFrom);if(!source||source.accountId!==day.accountId||source.versionId!==day.versionId||source.currency!==day.currency||source.date>=day.date)throw new RiskError("invalid");}
  for (const receipt of bundle.receipts) {
    if (!object(receipt)) throw new RiskError("invalid");
    const assignment = assignments.get(receipt.assignmentId);
    if (!object(receipt) || !text(receipt.id) || !text(receipt.tradeId) || !date(receipt.checkedAt) || !/^\d{4}-\d{2}-\d{2}$/.test(receipt.day) || !assignment || assignment.accountId !== receipt.accountId || assignment.versionId !== receipt.versionId || !Array.isArray(receipt.checks) || !object(receipt.inputs)) throw new RiskError("invalid");
    const ruleIds = new Set(versions.get(receipt.versionId)!.rules.map(rule => rule.id));
    const snapshot=receipt.inputs.dayLimits;
    if(object(snapshot)&&typeof snapshot.id==="string"){
      const day=bundle.days?.find(day=>day.id===snapshot.id);
      if(!day||day.accountId!==receipt.accountId||day.versionId!==receipt.versionId||day.assignmentId!==receipt.assignmentId||day.date!==receipt.day||snapshot.accountId!==day.accountId||snapshot.versionId!==day.versionId||snapshot.assignmentId!==day.assignmentId||snapshot.date!==day.date||snapshot.currency!==day.currency||snapshot.timezone!==day.timezone)throw new RiskError("invalid");
    }
    if (!unique(receipt.checks.map(check => check.ruleId)) || !receipt.checks.every(check => ruleIds.has(check.ruleId) && ["passed", "violated", "pending", "insufficient", "na"].includes(check.state) && typeof check.reason === "string" && (check.actual === undefined || Number.isFinite(check.actual)) && (check.limit === undefined || Number.isFinite(check.limit)))) throw new RiskError("invalid");
  }
  for (const receipt of bundle.receipts) if (receipt.parentId) {
    const parent=bundle.receipts.find(row=>row.id===receipt.parentId);
    if (!parent || parent.id===receipt.id || parent.accountId!==receipt.accountId || parent.tradeId!==receipt.tradeId || parent.versionId!==receipt.versionId || Date.parse(parent.checkedAt)>Date.parse(receipt.checkedAt)) throw new RiskError("invalid");
    const seen=new Set([receipt.id]);let ancestor:typeof parent|undefined=parent;
    while(ancestor){if(seen.has(ancestor.id))throw new RiskError("invalid");seen.add(ancestor.id);ancestor=bundle.receipts.find(row=>row.id===ancestor?.parentId);}
  }
  for (const list of [bundle.systems, bundle.assignments, bundle.receipts,bundle.days??[]]) if (!unique(list.map(row => row.id))) throw new RiskError("invalid");
  if(!unique((bundle.days??[]).map(row=>String(row.sequence))))throw new RiskError("invalid");
  // Limit individual cloud records, not the whole lifetime of a trading journal.
  const {systems:_systems,assignments:_assignments,receipts:_receipts,days:_days,...metadata}=bundle;
  const objects:unknown[]=[metadata,...bundle.assignments,...bundle.receipts,...(bundle.days??[])];
  for(const {versions,...system} of bundle.systems) objects.push(system,...versions);
  if (objects.some(object => jsonbTextLength(object) > JOURNAL_CLOUD_MAX_RECORD_BYTES)) throw new RiskError("tooLarge");
  return structuredClone(bundle); // preserve unknown fields, never silently sanitize newer data away
}
export function assignedRisk(bundle: RiskBundle, accountId: string, at: string): { assignment: RiskAssignment; version: RiskVersion } | null {
  if (!date(at)) return null;
  const assignment = bundle.assignments.filter(row => row.accountId === accountId && Date.parse(row.effectiveAt) <= Date.parse(at)).sort((a,b) => Date.parse(b.effectiveAt) - Date.parse(a.effectiveAt) || b.sequence - a.sequence)[0];
  if (!assignment?.versionId) return null;
  const version = bundle.systems.flatMap(system => system.versions).find(row => row.id === assignment.versionId);
  return version ? { assignment, version } : null;
}
/** Pure mutation planners. The storage layer must commit with expected revision. */
export function saveRiskSystem(bundle: RiskBundle, systemId: string | null, name: string, description: string, rules: RiskRule[], template: boolean, now: string, uuid: () => string): RiskBundle {
  if (!text(name) || !date(now)) throw new RiskError("invalid");
  rules.forEach(validateRiskRule);
  const systems = [...bundle.systems], index = systemId ? systems.findIndex(row => row.id === systemId) : -1;
  if (systemId && index < 0) throw new RiskError("missing");
  const old = index < 0 ? null : systems[index];
  if (old?.archivedAt) throw new RiskError("historical");
  const id = old?.id ?? uuid();
  const version: RiskVersion = { id: uuid(), systemId: id, number: (old?.versions.at(-1)?.number ?? 0) + 1, name: name.trim(), description, rules: structuredClone(rules), createdAt: now };
  const system: RiskSystem = { ...old, id, name: version.name, description, template, archivedAt: null, versions: [...(old?.versions ?? []), version] };
  if (index < 0) systems.push(system); else systems[index] = system;
  return parseRiskBundle({ ...bundle, systems });
}
export function assignRisk(bundle: RiskBundle, accountId: string, versionId: string | null, effectiveAt: string, now: string, uuid: () => string): RiskBundle {
  if (!text(accountId) || !date(effectiveAt) || !date(now) || Date.parse(effectiveAt) < Date.parse(now)) throw new RiskError("historical");
  const system = versionId ? bundle.systems.find(row => !row.archivedAt && row.versions.some(version => version.id === versionId)) : null;
  if (versionId && !system) throw new RiskError("missing");
  const assignment: RiskAssignment = { id: uuid(), accountId, versionId, systemId: system?.id ?? null, effectiveAt, sequence: bundle.assignments.reduce((max,row)=>Math.max(max,row.sequence),0) + 1 };
  return parseRiskBundle({ ...bundle, assignments: [...bundle.assignments, assignment] });
}
