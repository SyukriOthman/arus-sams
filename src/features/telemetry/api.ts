import { supabase } from '@/lib/supabase';
import type { WaterStatus } from '@/types/database';

export type StationReading = {
  stationId: string;
  priority: number;
  stationName: string;
  dangerLevel: number | null;
  currentLevel: number | null;
  status: WaterStatus;
  recordedAt: string | null;
};

type MappingRow = {
  priority: number;
  stations: { station_id: string; station_name: string; danger_level: number | null } | null;
};

// Port of loadSchoolTelemetry in PWA features/telemetry/useFloodDashboard.js:
// the school's mapped stations (ordered by priority) plus each station's latest water_data row.
export async function fetchSchoolTelemetry(schoolId: string): Promise<StationReading[]> {
  const { data: mappings, error } = await supabase
    .from('school_station')
    .select('priority, stations ( station_id, station_name, danger_level )')
    .eq('school_id', schoolId)
    .order('priority', { ascending: true });
  if (error) throw error;

  const rows = ((mappings ?? []) as unknown as MappingRow[]).filter((m) => m.stations);
  return Promise.all(
    rows.map(async (m) => {
      const station = m.stations!;
      // .maybeSingle(): a station with no readings yet shows "N/A" (the PWA now does the same).
      const { data: water } = await supabase
        .from('water_data')
        .select('water_level, status, recorded_at')
        .eq('station_id', station.station_id)
        .order('recorded_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      return {
        stationId: station.station_id,
        priority: m.priority,
        stationName: station.station_name,
        dangerLevel: station.danger_level,
        currentLevel: water ? Number(water.water_level) : null,
        status: ((water?.status as WaterStatus) ?? 'unknown') as WaterStatus,
        recordedAt: water?.recorded_at ?? null,
      };
    }),
  );
}

/**
 * Force Sync, same mechanism as the PWA (useFloodDashboard.js, Sarawak_Refactoring): set
 * schools.sync_requested and wait for the scraper (now a GitHub Actions runner) to reset it.
 * Polls every 2 s and gives up after 60 s, then the caller reloads the readings either way.
 *
 * SCRAPER-DEPENDENT: this matches the current Python worker (live_telemetry_worker.py).
 * If the team moves to the planned Supabase Edge Function, replace only this function with
 * an authenticated call such as `supabase.functions.invoke('ihydro-sync', { body: { schoolId } })`.
 */
export async function requestForceSync(schoolId: string): Promise<'done' | 'timeout'> {
  const { data: updatedRows, error } = await supabase
    .from('schools')
    .update({ sync_requested: true })
    .eq('school_id', schoolId)
    .select('school_id, sync_requested');
  if (error) throw new Error(`Database update error: ${error.message}`);
  if (!updatedRows || updatedRows.length === 0) {
    throw new Error(`No school row updated for school_id="${schoolId}". Check RLS UPDATE policy on "schools" or verify schoolId.`);
  }

  for (let attempt = 0; attempt < 30; attempt++) {
    await new Promise((r) => setTimeout(r, 2000));
    const { data } = await supabase.from('schools').select('sync_requested').eq('school_id', schoolId).maybeSingle();
    if (data && data.sync_requested === false) return 'done';
  }
  return 'timeout';
}
