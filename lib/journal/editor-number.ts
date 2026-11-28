/** Same decimal convention as parseNumberInput, but reject trailing garbage and non-finite values. */
export function validEditorNumber(raw: string): boolean {
  let value = raw.replace(/\s+/g, "");
  if (!value) return true;
  const comma = value.lastIndexOf(","), dot = value.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) value = comma < dot ? value.replace(/,/g, "") : value.replace(/\./g, "").replace(",", ".");
  else value = value.replace(",", ".");
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(value) && Number.isFinite(Number(value));
}
