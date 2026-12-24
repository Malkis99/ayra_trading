/**
 * SYNC-06: a content hash of anything this app keeps in the browser. Texts (key-value storage) are hashed as their exact UTF-8,
 * the same value the Q4 snapshot upload states. Records (IndexedDB structured clones) are hashed over a canonical, TYPED
 * encoding: object keys sorted, every type tagged, binary data by its own hash — so equal records of two devices have
 * equal hashes and values of different types never do. A value it does not know is an error, never a partial hash.
 */
export type Digest = (bytes: Uint8Array) => Promise<ArrayBuffer>;
export interface Encoded { readonly hash: string; readonly bytes: number }
export class UnsupportedValue extends Error {}

const MAX_DEPTH = 200;
const utf8 = (text: string) => new TextEncoder().encode(text);
const tagOf = (v: object) => Object.prototype.toString.call(v).slice(8, -1); // not instanceof: a clone may come from another realm

/** No lone surrogate (TextEncoder would silently replace it, and two different texts would share a hash). */
export const wellFormed = (s: string) => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(^|[^\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

export async function sha256Hex(bytes: Uint8Array, digest: Digest): Promise<string> {
  return Array.from(new Uint8Array(await digest(bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The text as it is stored. An ill-formed one is never "repaired": its JSON form (escaped surrogates) is hashed after a
 * 0xFF byte, which no UTF-8 text contains — so it cannot share a hash with any well-formed text.
 */
export async function encodeText(text: string, digest: Digest): Promise<Encoded> {
  if (wellFormed(text)) { const bytes = utf8(text); return { hash: await sha256Hex(bytes, digest), bytes: bytes.length }; }
  const json = utf8(JSON.stringify(text)), marked = new Uint8Array(json.length + 1);
  marked[0] = 0xff;
  marked.set(json, 1);
  return { hash: await sha256Hex(marked, digest), bytes: json.length };
}

function readBlob(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === "function") return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

export async function encodeRecord(value: unknown, digest: Digest): Promise<Encoded> {
  let binary = 0;
  const path = new Set<object>();
  const raw = async (kind: string, bytes: Uint8Array, ...more: unknown[]) => {
    binary += bytes.length;
    return [kind, bytes.length, await sha256Hex(bytes, digest), ...more];
  };
  const walk = async (v: unknown): Promise<unknown> => {
    switch (typeof v) {
      case "string": return ["s", v];
      case "boolean": return ["t", v];
      case "number": return ["n", Object.is(v, -0) ? "-0" : String(v)];
      case "bigint": return ["i", String(v)];
      case "undefined": return ["u"];
      case "object": break;
      default: throw new UnsupportedValue(typeof v);
    }
    if (v === null) return ["0"];
    if (path.has(v) || path.size >= MAX_DEPTH) throw new UnsupportedValue("cycle or depth");
    path.add(v);
    try {
      const tag = tagOf(v);
      if (Array.isArray(v)) {
        const out: unknown[] = ["a"];
        for (let i = 0; i < v.length; i++) out.push(i in v ? await walk(v[i]) : ["h"]);
        return out;
      }
      if (ArrayBuffer.isView(v)) return await raw(tag, new Uint8Array(v.buffer, v.byteOffset, v.byteLength).slice());
      switch (tag) {
        case "Object": {
          const out: unknown[] = ["o"], o = v as Record<string, unknown>;
          for (const k of Object.keys(o).sort()) out.push([k, await walk(o[k])]);
          return out;
        }
        case "Date": return ["d", String((v as Date).getTime())];
        case "RegExp": return ["r", (v as RegExp).source, (v as RegExp).flags];
        case "Boolean": case "Number": case "String": return ["w", await walk((v as { valueOf(): unknown }).valueOf())];
        case "Map": {
          const out: unknown[] = ["m"];
          for (const [k, x] of [...(v as Map<unknown, unknown>)]) out.push([await walk(k), await walk(x)]);
          return out;
        }
        case "Set": {
          const out: unknown[] = ["e"];
          for (const x of [...(v as Set<unknown>)]) out.push(await walk(x));
          return out;
        }
        case "ArrayBuffer": return await raw(tag, new Uint8Array(v as ArrayBuffer).slice());
        // lastModified is left out on purpose: a copy of the same file made on another device is the same content
        case "Blob": case "File": return await raw(tag, new Uint8Array(await readBlob(v as Blob)), (v as Blob).type, tag === "File" ? (v as File).name : null);
        default: throw new UnsupportedValue(tag);
      }
    } finally { path.delete(v); }
  };
  const text = utf8(JSON.stringify(await walk(value))); // JSON.stringify escapes lone surrogates: still one text per value
  return { hash: await sha256Hex(text, digest), bytes: text.length + binary };
}
