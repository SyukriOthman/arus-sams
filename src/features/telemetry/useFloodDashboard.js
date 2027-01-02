import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import {
  generateOfflineEvacuationDraft,
  writeInventorySnapshot,
} from "./offlineEvacuationGenerator";

const EVAC_CACHE_PREFIX = "arus_sams_evacuation_cache_";
const SYNC_POLL_INTERVAL_MS = 2000;
const SYNC_MAX_ATTEMPTS = 30;

function dispatchEvacuationGenerated(detail = {}) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent("evacuation_generated", { detail }),
  );
}

// Pure async helper: fetches from Supabase and returns enriched telemetry (no setState inside)
async function loadSchoolTelemetry(schoolId) {
  const { data: mappings, error: mapError } = await supabase
    .from("school_station")
    .select(`priority, stations (station_id, station_name, danger_level)`)
    .eq("school_id", schoolId)
    .order("priority", { ascending: true });

  if (mapError) throw mapError;

  return Promise.all(
    (mappings || []).map(async (mapping) => {
      const station = mapping.stations;
      const { data: waterData } = await supabase
        .from("water_data")
        .select("water_level, status, recorded_at")
        .eq("station_id", station.station_id)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      return {
        priority: mapping.priority,
        stationName: station.station_name,
        dangerLevel: station.danger_level,
        currentLevel: waterData ? waterData.water_level : "N/A",
        status: waterData ? waterData.status : "unknown",
        lastUpdated: waterData
          ? new Date(waterData.recorded_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })
          : "Never",
      };
    }),
  );
}

const ACTIVE_FLOOD_STATUSES = ["alert", "warning", "danger"];

async function loadPendingFloodAlertState(schoolId) {
  if (!schoolId) return false;
  try {
    const { count, error } = await supabase
      .from("flood_alerts")
      .select("id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .eq("status", "pending_verification");
    return !error && (count ?? 0) > 0;
  } catch {
    return false;
  }
}

export function useFloodDashboard(schoolId) {
  const [telemetry, setTelemetry] = useState([]);
  const [hasPendingFloodAlert, setHasPendingFloodAlert] = useState(false);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isGeneratingPlan, setIsGeneratingPlan] = useState(false);
  const [evacuationPlan, setEvacuationPlan] = useState([]);

  // Pre-cache assets & locations while online so offline draft generation can run
  const cacheSchoolInventory = useCallback(async () => {
    if (!schoolId) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    try {
      const [assetsRes, locationsRes] = await Promise.all([
        supabase.from("assets").select("*").eq("school_id", schoolId),
        supabase.from("locations").select("*").eq("school_id", schoolId),
      ]);

      if (!assetsRes.error && !locationsRes.error) {
        writeInventorySnapshot(schoolId, {
          assets: assetsRes.data || [],
          locations: locationsRes.data || [],
        });
      }
    } catch {
      // Ignore transient network errors during background inventory caching
    }
  }, [schoolId]);

  // Manual refresh helper for Force Sync or button clicks
  const fetchDashboardData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const [data, pendingAlert] = await Promise.all([
        loadSchoolTelemetry(schoolId),
        loadPendingFloodAlertState(schoolId),
        cacheSchoolInventory(),
      ]);
      setTelemetry(data);
      setHasPendingFloodAlert(pendingAlert);
    } catch (error) {
      console.error("Error fetching telemetry:", error.message);
    } finally {
      setLoading(false);
    }
  }, [schoolId, cacheSchoolInventory]);

  // Initial load on mount / schoolId change (setState only runs inside async callbacks)
  useEffect(() => {
    if (!schoolId) return;
    let ignore = false;

    Promise.all([
      loadSchoolTelemetry(schoolId),
      loadPendingFloodAlertState(schoolId),
    ])
      .then(([data, pendingAlert]) => {
        if (!ignore) {
          setTelemetry(data);
          setHasPendingFloodAlert(pendingAlert);
        }
      })
      .catch((error) => {
        console.error("Error fetching telemetry:", error.message);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    cacheSchoolInventory();

    const alertChannel = supabase
      .channel(`dashboard-flood-alerts-${schoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "flood_alerts",
          filter: `school_id=eq.${schoolId}`,
        },
        () => {
          void loadPendingFloodAlertState(schoolId).then((pendingAlert) => {
            if (!ignore) setHasPendingFloodAlert(pendingAlert);
          });
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      supabase.removeChannel(alertChannel);
    };
  }, [schoolId, cacheSchoolInventory]);

  const handleForceSync = async () => {
    if (!schoolId) return;
    setIsSyncing(true);
    try {
      const { data: updatedRows, error: updateError } = await supabase
        .from("schools")
        .update({ sync_requested: true })
        .eq("school_id", schoolId)
        .select("school_id, sync_requested");

      if (updateError) {
        throw new Error(`Database update error: ${updateError.message}`);
      }

      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(
          `No school row updated for school_id="${schoolId}". Check RLS UPDATE policy on "schools" or verify schoolId.`,
        );
      }

      let isPythonDone = false;
      let attempts = 0;

      while (!isPythonDone && attempts < SYNC_MAX_ATTEMPTS) {
        await new Promise((resolve) =>
          setTimeout(resolve, SYNC_POLL_INTERVAL_MS),
        );
        const { data } = await supabase
          .from("schools")
          .select("sync_requested")
          .eq("school_id", schoolId)
          .maybeSingle();

        if (data && data.sync_requested === false) {
          isPythonDone = true;
        }
        attempts++;
      }

      await fetchDashboardData();
    } catch (error) {
      console.error("Manual sync failed:", error);
      alert(`Force Sync failed: ${error.message}`);
    } finally {
      setIsSyncing(false);
    }
  };

  const handleGenerateEvacuationPlan = async () => {
    if (!schoolId) return;

    const confirmTrigger = window.confirm(
      "CRITICAL ACTION: Are you sure you want to trigger the flood evacuation plan? This will immediately notify teachers and assign assets to safe rooms.",
    );
    if (!confirmTrigger) return;

    setIsGeneratingPlan(true);
    const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;

    const saveDraftAndNotify = (reason) => {
      const draft = generateOfflineEvacuationDraft(schoolId);
      if (draft.orders.length === 0) {
        alert(
          "Offline draft failed: no cached assets found for this school. Load the dashboard online once first.",
        );
        return;
      }

      if (typeof window !== "undefined") {
        window.localStorage.setItem(
          `${EVAC_CACHE_PREFIX}${schoolId}`,
          JSON.stringify({
            orders: draft.orders,
            locationMap: draft.locationMap,
            cachedAt: draft.generatedAt,
            isOfflineDraft: true,
          }),
        );
      }

      setEvacuationPlan(draft.orders);
      dispatchEvacuationGenerated({ schoolId, offlineDraft: true });
      alert(
        `Offline Draft generated (${draft.orders.length} assets). ${reason} Reconcile with Supabase once online.`,
      );
    };

    try {
      if (offlineNow) {
        saveDraftAndNotify("No internet connection detected.");
        return;
      }

      const { data, error } = await supabase.rpc("generate_evacuation_plan", {
        p_school_id: schoolId,
      });
      if (error) throw error;

      setEvacuationPlan(data || []);
      dispatchEvacuationGenerated({ schoolId, offlineDraft: false });
      cacheSchoolInventory();
      alert(
        "Evacuation Plan generated successfully! Ground staff can now view their tasks.",
      );
    } catch (error) {
      console.error("Failed to generate evacuation plan:", error);
      saveDraftAndNotify("RPC unavailable; using cached inventory.");
    } finally {
      setIsGeneratingPlan(false);
    }
  };

  const hasActiveFloodCondition =
    telemetry.some((node) =>
      ACTIVE_FLOOD_STATUSES.includes(String(node.status || "").toLowerCase()),
    ) || hasPendingFloodAlert;

  return {
    telemetry,
    loading,
    isSyncing,
    isGeneratingPlan,
    evacuationPlan,
    hasActiveFloodCondition,
    handleForceSync,
    handleGenerateEvacuationPlan,
  };
}