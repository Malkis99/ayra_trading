const ID = /^[a-z][a-z0-9_]{0,39}\.[a-z][a-z0-9_]{0,79}$/;
const KEY = /^[a-z][a-zA-Z0-9_]{0,79}$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
const kindFeatures = {
  character: ["character", "characterBranches"],
  skin: ["character", "proCosmetics", "eliteCosmetics"],
  equipment: ["character", "proCosmetics", "eliteCosmetics"],
  animation: ["character", "proCosmetics", "eliteCosmetics"],
  background: ["character", "proCosmetics", "eliteProfile"],
  title: ["character", "proCosmetics", "eliteProfile"],
  quest: ["dailyQuests", "authorQuests", "storyQuests", "legendaryQuests"],
  campaign: ["authorQuests", "storyQuests", "legendaryQuests"],
  event: ["seasonalEvents", "earlyAccess"],
};
export const catalogKinds = Object.freeze(Object.keys(kindFeatures));
export function featuresForKind(kind) { return Object.prototype.hasOwnProperty.call(kindFeatures, kind) ? [...kindFeatures[kind]] : []; }
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
function exact(value, keys, name) {
  if (!object(value) || Object.keys(value).length !== keys.length || keys.some(key => !own(value, key))) throw Error(`${name}: invalid fields`);
}
function text(value, max) { return typeof value === "string" && value.trim() === value && value.length > 0 && value.length <= max && !/[\x00-\x1f<>]/.test(value); }
function key(value) { return typeof value === "string" && KEY.test(value); }
function reference(value) { return typeof value === "string" && ID.test(value); }
function asset(value) { return typeof value === "string" && /^universe\/[a-z0-9_/-]+\.(?:webp|png|svg|glb|gltf|json)$/.test(value) && !value.includes("//"); }

export function validateContentEntry(entry) {
  exact(entry, ["id", "revision", "kind", "feature", "names", "definition"], "entry");
  const { id, revision, kind, feature, names, definition } = entry;
  if (!reference(id) || typeof kind !== "string" || !own(kindFeatures, kind) || !id.startsWith(`${kind}.`)) throw Error("entry: invalid kind or id");
  if (!Number.isSafeInteger(revision) || revision < 1 || revision > 2147483647) throw Error(`${id}: invalid revision`);
  if (!kindFeatures[kind].includes(feature)) throw Error(`${id}: invalid feature`);
  exact(names, ["ru", "en"], `${id}: names`);
  if (!text(names.ru, 120) || !text(names.en, 120)) throw Error(`${id}: missing localized names`);
  if (!object(definition)) throw Error(`${id}: invalid definition`);
  if (kind === "skin" && definition.type === "palette") {
    exact(definition, ["type", "top", "bottom", "shoes", "accent"], `${id}: palette`);
    if (![definition.top, definition.bottom, definition.shoes, definition.accent].every(value => typeof value === "string" && HEX.test(value))) throw Error(`${id}: invalid palette`);
  } else if (kind === "quest") {
    exact(definition, ["verification", "rewardPolicy"], `${id}: quest`);
    if (!key(definition.verification) || !key(definition.rewardPolicy)) throw Error(`${id}: invalid quest policy`);
  } else if (kind === "campaign" || kind === "event") {
    exact(definition, ["questIds"], `${id}: campaign`);
    if (!Array.isArray(definition.questIds) || definition.questIds.length === 0 || definition.questIds.length > 500 || !definition.questIds.every(value => reference(value) && value.startsWith("quest.")) || new Set(definition.questIds).size !== definition.questIds.length) throw Error(`${id}: invalid quest references`);
  } else if (kind === "equipment") {
    exact(definition, ["asset", "slot"], `${id}: equipment`);
    if (!asset(definition.asset) || !["head", "top", "outer", "bottom", "shoes", "cloak", "gloves", "accessory", "aura", "companion"].includes(definition.slot)) throw Error(`${id}: invalid equipment`);
  } else {
    exact(definition, ["asset"], `${id}: asset`);
    if (!asset(definition.asset)) throw Error(`${id}: invalid asset path`);
  }
  return entry;
}

export function validateCatalog(manifest) {
  exact(manifest, ["schemaVersion", "entries"], "catalog");
  if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.entries) || manifest.entries.length === 0 || manifest.entries.length > 1000) throw Error("catalog: invalid schema or entry count");
  const ids = new Set();
  for (const entry of manifest.entries) {
    validateContentEntry(entry);
    const identity = `${entry.id}@${entry.revision}`;
    if (ids.has(identity)) throw Error(`${identity}: duplicate revision`);
    ids.add(identity);
  }
  return manifest.entries;
}
