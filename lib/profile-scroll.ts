/** View preferences only. Never stored with profile, journal or cloud data. */
export function profileScrollKey(owner: string, view: string, desktop: boolean): string {
  return `ayra.profile.scroll.v1:${encodeURIComponent(owner)}:${desktop ? "desktop" : "mobile"}:${view}`;
}

export function readProfileScroll(raw: string | null): number {
  if (raw === null || raw.trim() === "") return 0;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}
