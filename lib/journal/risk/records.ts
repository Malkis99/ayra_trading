import type { RiskAssignment, RiskBundle, RiskDay, RiskReceipt, RiskSystem, RiskVersion } from "./types";
import { emptyRiskBundle } from "./types";
import { parseRiskBundle, RiskError } from "./model";

export interface RiskObject { kind: "catalog" | "system" | "version" | "assignment" | "receipt" | "day"; id: string; data: Record<string, unknown>; }
export function riskObjects(bundle: RiskBundle): RiskObject[] {
  const {systems,assignments,receipts,days,revision:_revision,...metadata} = bundle;
  return [
    {kind:"catalog",id:"catalog",data:{...metadata,id:"catalog"}},
    ...systems.map(({versions:_versions,...system}):RiskObject => ({kind:"system",id:system.id,data:system})),
    ...systems.flatMap(system => system.versions.map(version => ({kind:"version" as const,id:version.id,data:version}))),
    ...assignments.map(assignment => ({kind:"assignment" as const,id:assignment.id,data:assignment})),
    ...receipts.map(receipt => ({kind:"receipt" as const,id:receipt.id,data:receipt})),
    ...(days??[]).map(day=>({kind:"day" as const,id:day.id,data:day})),
  ];
}
export function canonicalRisk(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalRisk).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).filter(([,value]) => value !== undefined).sort(([a],[b]) => a.localeCompare(b)).map(([key,value]) => `${JSON.stringify(key)}:${canonicalRisk(value)}`).join(",")}}`;
  return JSON.stringify(value) ?? "null";
}
export const riskObjectKey = (row: RiskObject) => `${row.kind}:${row.id}`;
/** Per-entity append/update deltas; a durable queue never duplicates the entire receipt history per edit. */
export function riskChanges(before: RiskBundle, after: RiskBundle): RiskObject[] {
  const old = new Map(riskObjects(before).map(row => [riskObjectKey(row),row]));
  const next = new Map(riskObjects(after).map(row => [riskObjectKey(row),row]));
  for (const [key, row] of old) {
    const changed = next.get(key);
    if (!changed || (!["system","catalog"].includes(row.kind) && canonicalRisk(row) !== canonicalRisk(changed))) throw new RiskError("historical");
  }
  return [...next.values()].filter(row => canonicalRisk(old.get(riskObjectKey(row))) !== canonicalRisk(row));
}
export function bundleFromRiskObjects(objects: RiskObject[]): RiskBundle {
  if (!Array.isArray(objects) || new Set(objects.map(riskObjectKey)).size !== objects.length) throw new RiskError("invalid");
  const base=emptyRiskBundle();
  let metadata: Record<string,unknown>={};
  const systems:RiskSystem[]=[], assignments:RiskAssignment[]=[], receipts:RiskReceipt[]=[], versions:RiskVersion[]=[],days:RiskDay[]=[];
  for(const row of objects) {
    if (!row || typeof row.id!=="string" || !row.data || typeof row.data!=="object" || row.data.id!==row.id) throw new RiskError("invalid");
    if(row.kind==="catalog") { const {id:_id,...rest}=row.data; metadata=rest; }
    else if(row.kind==="system") systems.push({...row.data,versions:[]} as unknown as RiskSystem);
    else if(row.kind==="version") versions.push(row.data as unknown as RiskVersion);
    else if(row.kind==="assignment") assignments.push(row.data as unknown as RiskAssignment);
    else if(row.kind==="receipt") receipts.push(row.data as unknown as RiskReceipt);
    else if(row.kind==="day") days.push(row.data as unknown as RiskDay);
    else throw new RiskError("newer");
  }
  for(const version of versions) { const system=systems.find(system=>system.id===version.systemId); if(!system) throw new RiskError("invalid"); system.versions.push(version); }
  for(const system of systems) system.versions.sort((a,b)=>a.number-b.number);
  return parseRiskBundle({...base,...metadata,systems,assignments,receipts,...(days.length?{days}: {})});
}
