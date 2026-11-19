// Shared helpers ported from the PWA.

/** Local calendar date as YYYY-MM-DD.
 * FIX vs PWA: the PWA used `toISOString().split('T')[0]`, which is the UTC date.
 * In Malaysia (UTC+8) that records audits made before 8am under the previous day. */
export function localDateString(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local time as HH:MM (24-hour), matching the PWA's inspection_time format. */
export function localTimeString(d: Date = new Date()): string {
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function formatDateTimeShort(d: Date = new Date()): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(
    d.getFullYear(),
  ).slice(-2)}, ${localTimeString(d)}`;
}

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return localTimeString(d);
}

export type LocationNode = {
  location_id: number;
  location_name: string;
  parent_location_id: number | null;
};

/** Builds "Block A › Ground Floor › Room 101" for every location id. */
export function buildLocationPaths(locations: LocationNode[], separator = ' › '): Record<number, string> {
  const map: Record<number, LocationNode> = {};
  locations.forEach((l) => {
    map[l.location_id] = l;
  });
  const paths: Record<number, string> = {};
  locations.forEach((loc) => {
    const parts: string[] = [];
    let cur: LocationNode | undefined = loc;
    let guard = 0;
    while (cur && guard < 20) {
      parts.unshift(cur.location_name);
      cur = cur.parent_location_id ? map[cur.parent_location_id] : undefined;
      guard++;
    }
    paths[loc.location_id] = parts.join(separator);
  });
  return paths;
}

export function roleLabel(role: string | null | undefined): string {
  return (role ?? '').replace(/_/g, ' ');
}
