import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import Card from "../../components/ui/Card";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import {
  areDemoControlsEnabled,
  formatEvacuationFeedback,
  formatMetric,
  formatSimulateFeedback,
  getTierBadgeVariant,
  partitionAlerts,
  resolveDemoWarningStatus,
  summarizeDeliveries,
} from "./floodAlertHelpers";
import {
  BellAlertIcon,
  PaperAirplaneIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  ClockIcon,
  XMarkIcon,
  BeakerIcon,
  ArrowTrendingUpIcon,
  ArrowUturnLeftIcon,
  ArrowRightIcon,
  ClipboardDocumentCheckIcon,
} from "@heroicons/react/24/outline";

const DEMO_STATION_ID = "SIM-BATU-KAWA";

async function extractFunctionError(error, fallbackMessage) {
  let message = error?.message || fallbackMessage;
  try {
    if (error?.context && typeof error.context.json === "function") {
      const payload = await error.context.json();
      if (typeof payload?.error === "string" && payload.error) {
        message = payload.error;
      } else if (payload?.error?.message) {
        message = payload.error.message;
      }
    }
  } catch {
    // Keep fallback message if response body is not JSON
  }
  return message;
}

async function querySchoolAlerts(schoolId) {
  if (!schoolId) return { data: [], error: null };
  const { data, error } = await supabase
    .from("flood_alerts")
    .select(
      "id, school_id, status, tier, station_id, station_name, water_level_m, threshold_m, message, verified_by, verified_at, created_at"
    )
    .eq("school_id", schoolId)
    .order("created_at", { ascending: false });

  if (error) return { data: [], error };
  return { data: data || [], error: null };
}

async function queryDeliverySummaries(broadcastAlertIds) {
  if (!broadcastAlertIds || broadcastAlertIds.length === 0) return {};
  try {
    const { data, error } = await supabase
      .from("alert_deliveries")
      .select("alert_id, status")
      .in("alert_id", broadcastAlertIds);

    if (error || !Array.isArray(data)) return {};
    return summarizeDeliveries(data);
  } catch {
    return {};
  }
}

async function queryActiveEvacuationCount(schoolId) {
  if (!schoolId) return 0;
  try {
    const { count, error } = await supabase
      .from("evacuation_orders")
      .select("order_id", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .in("status", ["pending", "in_progress"]);
    if (error) return 0;
    return count ?? 0;
  } catch {
    return 0;
  }
}

export default function FloodAlertsView({
  schoolId,
  userRole,
  onAlertsChanged,
  onNavigate,
}) {
  const [pendingAlerts, setPendingAlerts] = useState([]);
  const [historyAlerts, setHistoryAlerts] = useState([]);
  const [deliveryMap, setDeliveryMap] = useState({});
  const [activeEvacuationCount, setActiveEvacuationCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [alertNotes, setAlertNotes] = useState({});
  const [processingAlertId, setProcessingAlertId] = useState(null);
  const [simulateTier, setSimulateTier] = useState("danger");
  const [simulating, setSimulating] = useState(false);
  const [resettingDemo, setResettingDemo] = useState(false);
  const [demoEscalation, setDemoEscalation] = useState(null);
  const [actionError, setActionError] = useState("");
  const [actionFeedback, setActionFeedback] = useState("");

  const canVerifyAlerts = ["headmaster", "asset_teacher", "superadmin"].includes(
    String(userRole || "").toLowerCase()
  );
  const showDemoControls = canVerifyAlerts && areDemoControlsEnabled();

  const applyAlertRows = useCallback(async (rows, isCancelled = () => false) => {
    const { pending, history, broadcastIds } = partitionAlerts(rows);

    const summaries = await queryDeliverySummaries(broadcastIds);
    if (isCancelled()) return;

    setPendingAlerts(pending);
    setHistoryAlerts(history);
    setDeliveryMap(summaries);
  }, []);

  const refreshAlerts = useCallback(async () => {
    if (!schoolId || !canVerifyAlerts) return;
    setLoading(true);
    setLoadError("");

    const [{ data, error }, evacCount] = await Promise.all([
      querySchoolAlerts(schoolId),
      queryActiveEvacuationCount(schoolId),
    ]);
    if (error) {
      setLoadError(error.message || "Failed to load flood alerts.");
      setLoading(false);
      return;
    }

    setActiveEvacuationCount(evacCount);
    await applyAlertRows(data);
    setLoading(false);
    onAlertsChanged?.();
  }, [schoolId, canVerifyAlerts, applyAlertRows, onAlertsChanged]);

  useEffect(() => {
    if (!schoolId || !canVerifyAlerts) return;
    let cancelled = false;

    async function loadAlerts() {
      const [{ data, error }, evacCount] = await Promise.all([
        querySchoolAlerts(schoolId),
        queryActiveEvacuationCount(schoolId),
      ]);
      if (cancelled) return;

      setActiveEvacuationCount(evacCount);

      if (error) {
        setLoadError(error.message || "Failed to load flood alerts.");
        setLoading(false);
        return;
      }

      setLoadError("");
      await applyAlertRows(data, () => cancelled);
      if (!cancelled) setLoading(false);
    }

    loadAlerts();

    const channel = supabase
      .channel(`flood-alerts-view-${schoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "flood_alerts",
          filter: `school_id=eq.${schoolId}`,
        },
        () => {
          loadAlerts();
        }
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "evacuation_orders",
          filter: `school_id=eq.${schoolId}`,
        },
        () => {
          loadAlerts();
        }
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [schoolId, canVerifyAlerts, applyAlertRows]);

  useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => setActionFeedback(""), 6000);
    return () => window.clearTimeout(timer);
  }, [actionFeedback]);

  const handleSimulateAlert = async (tierOverride) => {
    const activeTier =
      typeof tierOverride === "string" ? tierOverride : simulateTier;
    if (!showDemoControls || simulating || !schoolId) return null;

    setSimulating(true);
    setActionError("");
    setActionFeedback("");

    try {
      const { data, error } = await supabase.functions.invoke(
        "dispatch-flood-alert",
        {
          body: {
            action: "simulate",
            school_id: schoolId,
            station_id: DEMO_STATION_ID,
            tier: activeTier,
          },
        }
      );

      if (error || !data?.ok) {
        const message = await extractFunctionError(
          error,
          data?.error || "Failed to simulate test flood alert."
        );
        setActionError(message);
        return null;
      }

      setActionFeedback(formatSimulateFeedback(activeTier, data));
      await refreshAlerts();
      return data;
    } catch (err) {
      setActionError(err?.message || "Failed to simulate test flood alert.");
      return null;
    } finally {
      setSimulating(false);
    }
  };

  const handleStartEscalationDemo = async () => {
    if (!showDemoControls) return;
    const data = await handleSimulateAlert("warning");
    if (!data?.alert_id) return;
    setDemoEscalation({
      warningAlertId: data.alert_id,
      stationId: data.station_id || DEMO_STATION_ID,
      dangerTriggered: false,
      dangerAutoBroadcast: false,
    });
  };

  const handleTriggerEscalatedDanger = async () => {
    if (!showDemoControls) return;
    const data = await handleSimulateAlert("danger");
    if (!data?.alert_id) return;
    setDemoEscalation((prev) =>
      prev
        ? {
            ...prev,
            dangerTriggered: true,
            dangerAutoBroadcast: Boolean(data.auto_broadcast),
          }
        : null
    );
  };

  const handleResetDemo = async () => {
    if (!showDemoControls || resettingDemo || !schoolId) return;

    setResettingDemo(true);
    setActionError("");
    setActionFeedback("");

    try {
      const { data, error } = await supabase.functions.invoke(
        "dispatch-flood-alert",
        {
          body: {
            action: "reset_demo",
            school_id: schoolId,
            station_id: DEMO_STATION_ID,
          },
        }
      );

      if (error || !data?.ok) {
        const message = await extractFunctionError(
          error,
          data?.error || "Failed to reset simulated demo alerts."
        );
        setActionError(message);
        return;
      }

      setDemoEscalation(null);
      if (typeof window !== "undefined") {
        window.localStorage.removeItem(`arus_sams_evacuation_cache_${schoolId}`);
        window.dispatchEvent(new Event("evacuation_reset"));
      }
      const count = data.reset_count ?? 0;
      const clearedTasks = data.cleared_evacuation_orders ?? 0;
      const clearedTasksSuffix =
        clearedTasks > 0
          ? ` ${clearedTasks} active evacuation task${clearedTasks === 1 ? "" : "s"} cleared.`
          : "";
      setActionFeedback(
        `Demo reset complete (${count} simulated alert${count === 1 ? "" : "s"} cleared).${clearedTasksSuffix}`
      );
      await refreshAlerts();
    } catch (err) {
      setActionError(
        err?.message || "Failed to reset simulated demo alerts."
      );
    } finally {
      setResettingDemo(false);
    }
  };

  const demoWarningStatus = resolveDemoWarningStatus(
    demoEscalation,
    pendingAlerts,
    historyAlerts
  );

  const handleDispatchAlert = async (alert, action) => {
    if (processingAlertId) return;
    const trimmedNote = (alertNotes[alert.id] || "").trim();

    setProcessingAlertId(alert.id);
    setActionError("");
    setActionFeedback("");

    try {
      const body = {
        alert_id: alert.id,
        action,
        ...(trimmedNote ? { note: trimmedNote } : {}),
      };

      const { data, error } = await supabase.functions.invoke(
        "dispatch-flood-alert",
        { body }
      );

      if (error || !data?.ok) {
        const message = await extractFunctionError(
          error,
          data?.error || "Failed to process flood alert."
        );
        setActionError(message);
        await refreshAlerts();
        return;
      }

      setAlertNotes((prev) => {
        const next = { ...prev };
        delete next[alert.id];
        return next;
      });

      if (action === "broadcast") {
        if (
          (data.evacuation_plan?.triggered ||
            data.evacuation_plan?.already_active) &&
          typeof window !== "undefined"
        ) {
          window.dispatchEvent(new Event("evacuation_generated"));
        }
        setActionFeedback(
          `Broadcast sent for ${alert.station_name}: ${data.sent_count ?? 0} sent, ${data.failed_count ?? 0} failed.${formatEvacuationFeedback(
            data.evacuation_plan
          )}`
        );
      } else {
        setActionFeedback(
          `Dismissed ${String(alert.tier || "").toUpperCase()} alert for ${alert.station_name}.`
        );
      }

      await refreshAlerts();
    } catch (err) {
      setActionError(err?.message || "Failed to process flood alert.");
    } finally {
      setProcessingAlertId(null);
    }
  };

  if (!canVerifyAlerts) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto mt-10">
        <h2 className="text-lg font-bold text-red-700 mb-1">Access Denied</h2>
        <p className="text-sm text-slate-500">
          Flood alert verification is restricted to Headmasters, Asset Teachers,
          and Ministry administrators.
        </p>
      </Card>
    );
  }

  if (!schoolId) {
    return (
      <Card className="p-8 text-center max-w-lg mx-auto mt-10">
        <h2 className="text-lg font-bold text-slate-800 mb-1">
          No School Selected
        </h2>
        <p className="text-sm text-slate-500">
          Select a school account to review pending flood alerts and history.
        </p>
      </Card>
    );
  }

  return (
    <div className="fade-in space-y-6 relative">
      {/* HEADER BANNER */}
      <Card className="p-4 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-red-50 rounded-xl border border-red-100 shrink-0">
              <BellAlertIcon className="w-6 h-6 text-red-600" />
            </div>
            <div>
              <h1 className="text-xl md:text-2xl font-bold text-slate-800">
                Flood Alerts
              </h1>
              <p className="text-slate-500 text-sm mt-0.5">
                Verify pending telemetry alerts before broadcasting to Telegram
                and review past alert history.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
            {showDemoControls && (
              <>
                <select
                  aria-label="Simulated alert tier"
                  value={simulateTier}
                  onChange={(e) => setSimulateTier(e.target.value)}
                  disabled={simulating || resettingDemo}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 shadow-xs whitespace-nowrap focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 outline-none disabled:opacity-50 cursor-pointer"
                >
                  <option value="alert">Alert</option>
                  <option value="warning">Warning</option>
                  <option value="danger">Danger</option>
                </select>
                <button
                  type="button"
                  disabled={simulating || resettingDemo}
                  onClick={() => handleSimulateAlert()}
                  className="h-10 px-3.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 hover:border-amber-400 text-amber-900 text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-amber-400"
                >
                  {simulating ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <BeakerIcon className="w-4 h-4 shrink-0" />
                  )}
                  {simulating ? "Simulating..." : "Simulate Test Alert"}
                </button>
                <button
                  type="button"
                  disabled={simulating || resettingDemo}
                  onClick={handleStartEscalationDemo}
                  className="h-10 px-3.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 hover:border-teal-400 text-teal-900 text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-teal-500"
                >
                  <ArrowTrendingUpIcon className="w-4 h-4 shrink-0" />
                  Simulate Escalation (Warning → Danger)
                </button>
                <button
                  type="button"
                  disabled={simulating || resettingDemo}
                  onClick={handleResetDemo}
                  className="h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-red-50 hover:border-red-300 text-slate-700 hover:text-red-700 text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-red-400"
                >
                  {resettingDemo ? (
                    <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <ArrowUturnLeftIcon className="w-4 h-4 shrink-0" />
                  )}
                  {resettingDemo ? "Resetting..." : "Reset Demo"}
                </button>
              </>
            )}

            <button
              type="button"
              disabled={loading}
              onClick={refreshAlerts}
              className="h-10 px-3.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 hover:border-slate-400 text-slate-700 text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-offset-1 focus:ring-slate-400"
            >
              <ArrowPathIcon
                className={`w-4 h-4 shrink-0 ${loading ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
          </div>
        </div>
      </Card>

      {/* LIVE ESCALATION DEMO STEP BANNER */}
      {showDemoControls && demoEscalation && (
        <div
          className={`flex flex-col md:flex-row md:items-center justify-between gap-3 p-4 rounded-xl border text-sm ${
            demoEscalation.dangerTriggered
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : demoWarningStatus === "broadcast"
              ? "bg-teal-50 border-teal-200 text-teal-900"
              : demoWarningStatus === "dismissed"
              ? "bg-amber-50 border-amber-200 text-amber-900"
              : "bg-sky-50 border-sky-200 text-sky-900"
          }`}
        >
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge
                variant={
                  demoEscalation.dangerTriggered
                    ? "active"
                    : demoWarningStatus === "broadcast"
                    ? "brand"
                    : demoWarningStatus === "dismissed"
                    ? "warning"
                    : "alert"
                }
              >
                {demoEscalation.dangerTriggered
                  ? "Demo Complete"
                  : demoWarningStatus === "broadcast"
                  ? "Step 2/2"
                  : "Step 1/2"}
              </Badge>
              <span className="font-mono text-xs font-semibold opacity-80">
                Station: {demoEscalation.stationId}
              </span>
            </div>
            <p className="font-medium leading-snug">
              {demoEscalation.dangerTriggered
                ? "Simulated Danger queued as pending verification — confirm via Headmaster or Asset Teacher before broadcasting or activating Evacuation Tasks."
                : demoWarningStatus === "broadcast"
                ? "Warning confirmed! Click Trigger Escalated Danger to create a simulated Danger alert awaiting verification."
                : demoWarningStatus === "dismissed"
                ? "Warning was dismissed — clicking Trigger Escalated Danger will require verification."
                : "Step 1/2: Warning queued for verification — confirm via Headmaster or Asset Teacher, then trigger Danger."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!demoEscalation.dangerTriggered && (
              <button
                type="button"
                disabled={
                  simulating ||
                  resettingDemo ||
                  demoWarningStatus === "pending_verification"
                }
                onClick={handleTriggerEscalatedDanger}
                className="h-10 px-3.5 rounded-xl border border-red-300 bg-red-600 hover:bg-red-700 text-white text-sm font-semibold shadow-xs inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {simulating ? (
                  <ArrowPathIcon className="w-4 h-4 animate-spin shrink-0" />
                ) : (
                  <ArrowTrendingUpIcon className="w-4 h-4 shrink-0" />
                )}
                Trigger Escalated Danger
              </button>
            )}
            <button
              type="button"
              onClick={() => setDemoEscalation(null)}
              aria-label="Close demo banner"
              className="p-1.5 rounded-lg opacity-60 hover:opacity-100 cursor-pointer"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}

      {/* ACTIVE EVACUATION LIST STATUS */}
      {activeEvacuationCount > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-900 text-sm">
          <div className="flex items-center gap-2.5 min-w-0">
            <ClipboardDocumentCheckIcon className="w-5 h-5 text-red-600 shrink-0" />
            <span className="font-semibold">
              Active Evacuation List: {activeEvacuationCount} pending/in-progress
              asset task{activeEvacuationCount === 1 ? "" : "s"}.
            </span>
          </div>
          {onNavigate && (
            <button
              type="button"
              onClick={() => onNavigate("evacuation-orders")}
              className="h-9 px-3.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer shrink-0 transition-colors"
            >
              Open Evacuation Tasks
              <ArrowRightIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* STATUS BANNERS */}
      {loadError && (
        <div className="flex items-start justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-semibold">
          <div className="flex items-start gap-2.5">
            <ExclamationTriangleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => setLoadError("")}
            aria-label="Dismiss load error"
            className="text-red-400 hover:text-red-600 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {actionError && (
        <div className="flex items-start justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-semibold">
          <div className="flex items-start gap-2.5">
            <ExclamationTriangleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionError("")}
            aria-label="Dismiss error"
            className="text-red-400 hover:text-red-600 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {actionFeedback && (
        <div className="flex items-center justify-between gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm font-semibold">
          <div className="flex items-center gap-2.5">
            <CheckCircleIcon className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{actionFeedback}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionFeedback("")}
            aria-label="Dismiss message"
            className="text-emerald-500 hover:text-emerald-700 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* SECTION 1: PENDING VERIFICATION */}
      <Card
        className={`overflow-hidden ${
          pendingAlerts.length > 0 ? "border-amber-200" : ""
        }`}
      >
        {pendingAlerts.length > 0 && (
          <div className="h-1 bg-gradient-to-r from-amber-500 via-orange-500 to-red-500" />
        )}
        <div className="p-5 md:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base md:text-lg font-bold text-slate-800">
                Pending Verification
              </h2>
              {pendingAlerts.length > 0 && (
                <span className="px-2 py-0.5 text-xs font-bold rounded-full bg-red-600 text-white">
                  {pendingAlerts.length}
                </span>
              )}
            </div>
            <span className="text-xs font-medium text-slate-500">
              Headmaster or Asset Teacher verification required before Telegram
              broadcast
            </span>
          </div>

          {loading ? (
            <div className="py-10 text-center text-sm font-medium text-slate-500 animate-pulse">
              Loading flood alerts...
            </div>
          ) : pendingAlerts.length === 0 ? (
            <div className="py-10 px-4 text-center bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
              <CheckCircleIcon className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">
                All clear — no pending flood alerts
              </p>
              <p className="text-xs text-slate-500 mt-1">
                New alert, warning, or danger readings from iHYDRO stations will
                appear here automatically.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {pendingAlerts.map((alert) => {
                const isBusy = processingAlertId === alert.id;
                return (
                  <div
                    key={alert.id}
                    className="py-4 first:pt-1 last:pb-0 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant={getTierBadgeVariant(alert.tier)}>
                          {alert.tier}
                        </Badge>
                        <span className="font-bold text-slate-800 text-sm sm:text-base">
                          {alert.station_name}
                        </span>
                        <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-100 px-2 py-0.5 rounded-md">
                          {formatMetric(alert.water_level_m)} / threshold{" "}
                          {formatMetric(alert.threshold_m)}
                        </span>
                        {alert.created_at && (
                          <span className="inline-flex items-center gap-1 text-xs text-slate-400">
                            <ClockIcon className="w-3.5 h-3.5" />
                            {new Date(alert.created_at).toLocaleString()}
                          </span>
                        )}
                      </div>
                      {alert.message && (
                        <p className="text-xs sm:text-sm text-slate-600 leading-snug">
                          {alert.message}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                      <input
                        type="text"
                        value={alertNotes[alert.id] || ""}
                        onChange={(e) =>
                          setAlertNotes((prev) => ({
                            ...prev,
                            [alert.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional broadcast note..."
                        disabled={isBusy}
                        className="sm:w-56 px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs sm:text-sm text-slate-800 placeholder:text-slate-400 focus:ring-2 focus:ring-teal-500/30 focus:border-teal-600 outline-none disabled:opacity-60"
                      />
                      <Button
                        type="button"
                        variant="primary"
                        disabled={isBusy}
                        onClick={() => handleDispatchAlert(alert, "broadcast")}
                        className="px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap"
                      >
                        {isBusy ? (
                          <ArrowPathIcon className="w-4 h-4 animate-spin" />
                        ) : (
                          <PaperAirplaneIcon className="w-4 h-4 -rotate-45" />
                        )}
                        Confirm &amp; Broadcast
                      </Button>
                      <Button
                        type="button"
                        variant="cancel"
                        disabled={isBusy}
                        onClick={() => handleDispatchAlert(alert, "dismiss")}
                        className="px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap"
                      >
                        Dismiss
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </Card>

      {/* SECTION 2: ALERT HISTORY */}
      <Card className="overflow-hidden">
        <div className="p-5 md:p-6 border-b border-slate-100 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base md:text-lg font-bold text-slate-800">
              Alert History
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Past broadcast and dismissed flood alerts ordered from newest to
              oldest.
            </p>
          </div>
          <Badge variant="neutral">{historyAlerts.length} total</Badge>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm font-medium text-slate-500 animate-pulse">
            Loading alert history...
          </div>
        ) : historyAlerts.length === 0 ? (
          <div className="p-10 text-center bg-slate-50/50">
            <ClockIcon className="w-10 h-10 text-slate-300 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">
              No past alerts recorded yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Broadcast and dismissed alerts will appear here for auditing.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Tier
                  </th>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Station
                  </th>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Water Level
                  </th>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Status
                  </th>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Delivery
                  </th>
                  <th className="p-4 text-xs font-bold uppercase tracking-wider">
                    Timestamp
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {historyAlerts.map((alert) => {
                  const summary = deliveryMap[alert.id];
                  const isBroadcast = alert.status === "broadcast";

                  return (
                    <tr key={alert.id}>
                      <td className="p-4 align-middle">
                        <Badge variant={getTierBadgeVariant(alert.tier)}>
                          {alert.tier}
                        </Badge>
                      </td>
                      <td className="p-4 align-middle">
                        <p className="font-bold text-slate-800">
                          {alert.station_name}
                        </p>
                        {alert.message && (
                          <p className="text-xs text-slate-500 mt-0.5">
                            {alert.message}
                          </p>
                        )}
                      </td>
                      <td className="p-4 align-middle">
                        <span className="font-mono text-xs font-semibold text-slate-700">
                          {formatMetric(alert.water_level_m)}
                        </span>
                        <span className="text-xs text-slate-400 block">
                          Threshold: {formatMetric(alert.threshold_m)}
                        </span>
                      </td>
                      <td className="p-4 align-middle">
                        <Badge variant={isBroadcast ? "active" : "neutral"}>
                          {alert.status}
                        </Badge>
                      </td>
                      <td className="p-4 align-middle text-xs text-slate-600">
                        {isBroadcast ? (
                          summary ? (
                            <span className="font-semibold">
                              <span className="text-emerald-700">
                                {summary.sent} sent
                              </span>
                              {summary.failed > 0 && (
                                <>
                                  {" · "}
                                  <span className="text-red-600">
                                    {summary.failed} failed
                                  </span>
                                </>
                              )}
                            </span>
                          ) : (
                            <span className="text-slate-400">No deliveries</span>
                          )
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="p-4 align-middle text-xs text-slate-500">
                        <span className="block">
                          {alert.created_at
                            ? new Date(alert.created_at).toLocaleString()
                            : "—"}
                        </span>
                        {alert.verified_at && (
                          <span className="text-[11px] text-slate-400 block mt-0.5">
                            Action:{" "}
                            {new Date(alert.verified_at).toLocaleString()}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
