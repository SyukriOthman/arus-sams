import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

export type FloodAlert = { active: boolean; stationName: string | null };

/**
 * Port of the Realtime listener in PWA hooks/useArusAuth.js that drives the red alert banner.
 *
 * FIXES vs PWA:
 *  - The PWA reacted to ANY station in Sarawak. This only reacts to stations mapped to the
 *    user's school (school_station).
 *  - The PWA only checked `is_critical`, which the Python scraper never sets (only the simulator
 *    did). This also treats status = 'danger' as critical.
 *  - The PWA only knew about new inserts after the page opened. This also checks the latest
 *    reading of each station on start, so an ongoing danger level shows immediately.
 */
export function useFloodAlert(schoolId: string | null): FloodAlert {
  const [alert, setAlert] = useState<FloodAlert>({ active: false, stationName: null });
  const stationNames = useRef<Record<string, string>>({});
  const criticalByStation = useRef<Record<string, boolean>>({});

  useEffect(() => {
    if (!schoolId) return;
    let cancelled = false;

    const recompute = () => {
      const hit = Object.entries(criticalByStation.current).find(([, critical]) => critical);
      setAlert(hit ? { active: true, stationName: stationNames.current[hit[0]] ?? null } : { active: false, stationName: null });
    };

    const isCritical = (row: { status?: string | null; is_critical?: boolean | null }) =>
      row.is_critical === true || row.status === 'danger';

    (async () => {
      const { data } = await supabase
        .from('school_station')
        .select('stations ( station_id, station_name )')
        .eq('school_id', schoolId);
      if (cancelled || !data) return;
      const stations = (data as unknown as { stations: { station_id: string; station_name: string } | null }[])
        .map((r) => r.stations)
        .filter((s): s is { station_id: string; station_name: string } => !!s);
      stationNames.current = Object.fromEntries(stations.map((s) => [s.station_id, s.station_name]));

      await Promise.all(
        stations.map(async (s) => {
          const { data: latest } = await supabase
            .from('water_data')
            .select('status, is_critical')
            .eq('station_id', s.station_id)
            .order('recorded_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          criticalByStation.current[s.station_id] = latest ? isCritical(latest) : false;
        }),
      );
      if (!cancelled) recompute();
    })();

    const channel = supabase
      .channel(`water_data_alerts_${schoolId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'water_data' }, (payload) => {
        const row = payload.new as { station_id?: string; status?: string | null; is_critical?: boolean | null };
        if (!row.station_id || !(row.station_id in stationNames.current)) return;
        criticalByStation.current[row.station_id] = isCritical(row);
        recompute();
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [schoolId]);

  return alert;
}
