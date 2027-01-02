import { useState, useEffect, useCallback } from "react";
import { supabase } from "./supabaseClient";
import { BellAlertIcon, ArrowRightIcon } from "@heroicons/react/24/outline";

// --- 1. HOOKS & CONTEXT ---
import { useArusAuth } from "./hooks/useArusAuth";

// --- 2. GLOBAL UI & LAYOUT ---
import Sidebar from "./components/Sidebar";
import TopMobileBar from "./components/TopMobileBar";

// --- 3. FEATURE MODULES ---
// Auth Identity
import Auth from "./features/auth/Auth";
import AccountActivation from "./features/auth/AccountActivation";
import UserProfile from "./features/auth/UserProfile";
import ForgotPassword from "./features/auth/ForgotPassword";
import UpdatePassword from "./features/auth/UpdatePassword";

// Ministry (Super Admin)
import SuperAdminDashboard from "./features/ministry/SuperAdminDashboard";

// School Admin (Headmaster)
import AdminDashboard from "./features/school/AdminDashboard";
import SchoolProfile from "./components/SchoolProfile";

// Telemetry (iHYDRO)
import EvacuationTracker from "./features/telemetry/EvacuationTracker";
import FloodAlertsView from "./features/alerts/FloodAlertsView";
import TelemetryStations from "./pages/TelemetryStations";
import { getHighestSeverityAlert } from "./features/alerts/floodAlertHelpers";
import {
  buildActiveRecommendationMap,
  NON_RECOMMENDABLE_STATUSES,
} from "./utils/disposalRecommendations";

// --- 4. LEGACY COMPONENTS & PAGES ---
// Asset Management
import AssetMasterList from "./features/assets/AssetMasterList";
import AssetMoveRequests from "./features/assets/AssetMoveRequests";
import AssetDisposalView from "./features/assets/AssetDisposalView";
import AssetRegistration from "./pages/AssetRegistration";
import AssetsByLocation from "./pages/AssetsByLocation";
import WebAudit from "./pages/WebAudit";

// Utilities
import LocationManager from "./pages/LocationManager";

async function queryPendingFloodAlerts(schoolId) {
  if (!schoolId) return [];
  const { data, error } = await supabase
    .from("flood_alerts")
    .select("id, tier, station_name, water_level_m, threshold_m, created_at")
    .eq("school_id", schoolId)
    .eq("status", "pending_verification")
    .order("created_at", { ascending: false });
  if (error || !data) return [];
  return data;
}

async function queryPendingMoveCount(schoolId) {
  if (!schoolId) return 0;
  const { count, error } = await supabase
    .from("asset_move_requests")
    .select("*", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("status", "pending");
  if (error) return 0;
  return count ?? 0;
}

async function queryDisposalBadgeCounts(schoolId) {
  if (!schoolId) return { actionableCount: 0, recommendedCount: 0 };

  const { data: assetsData, error } = await supabase
    .from("assets")
    .select("asset_id, status")
    .eq("school_id", schoolId);
  if (error || !assetsData) return { actionableCount: 0, recommendedCount: 0 };

  const actionableCount = assetsData.filter((a) =>
    ["Disposal Approved", "Disposal Rejected", "Rejected"].includes(a.status),
  ).length;

  const candidateIds = assetsData
    .filter((a) => a.asset_id && !NON_RECOMMENDABLE_STATUSES.includes(a.status))
    .map((a) => a.asset_id);

  if (candidateIds.length === 0) {
    return { actionableCount, recommendedCount: 0 };
  }

  const [inspectionsRes, logsRes] = await Promise.all([
    supabase
      .from("asset_inspection")
      .select(
        "asset_id, asset_condition, remarks, follow_up_action, inspector_name, image_url, verified_at",
      )
      .in("asset_id", candidateIds)
      .in("asset_condition", ["Recommended for Disposal", "Good"])
      .order("verified_at", { ascending: false })
      .then(
        (res) => res,
        () => ({ data: [], error: null }),
      ),
    supabase
      .from("log_history")
      .select("asset_id, log_details, log_timestamp")
      .in("asset_id", candidateIds)
      .or(
        "log_details.ilike.Disposal Recommendation%,log_details.ilike.Marked Repaired%",
      )
      .order("log_timestamp", { ascending: false })
      .then(
        (res) => res,
        () => ({ data: [], error: null }),
      ),
  ]);

  const activeRecs = buildActiveRecommendationMap(
    assetsData,
    !inspectionsRes.error && inspectionsRes.data ? inspectionsRes.data : [],
    !logsRes.error && logsRes.data ? logsRes.data : [],
  );

  return {
    actionableCount,
    recommendedCount: Object.keys(activeRecs).length,
  };
}

async function queryPendingAuditCount(schoolId) {
  if (!schoolId) return 0;
  const { count, error } = await supabase
    .from("assets")
    .select("*", { count: "exact", head: true })
    .eq("school_id", schoolId)
    .eq("status", "Audit Requested");
  if (error) return 0;
  return count ?? 0;
}

function isRecoveryUrl() {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname;
  const hash = window.location.hash;
  const search = window.location.search;
  return (
    path === "/update-password" ||
    hash.includes("type=recovery") ||
    search.includes("type=recovery")
  );
}

function App() {
  // Routing UI State
  const [currentTab, setCurrentTab] = useState(() =>
    isRecoveryUrl() ? "update-password" : "web-audit",
  );
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() =>
    isRecoveryUrl(),
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [pendingAlerts, setPendingAlerts] = useState([]);
  const [pendingMoveCount, setPendingMoveCount] = useState(0);
  const [actionableDisposalCount, setActionableDisposalCount] = useState(0);
  const [recommendedDisposalCount, setRecommendedDisposalCount] = useState(0);
  const [pendingAuditCount, setPendingAuditCount] = useState(0);

  // Bring in all the complex logic from our Custom Hook
  const {
    session,
    userRole,
    userSchoolId,
    mustChangePassword,
    authChecking,
    handleDemoLogin,
    handleSignOut,
    handleSessionUpdate,
    handleActivationComplete,
  } = useArusAuth(setCurrentTab);

  // Listen for Supabase PASSWORD_RECOVERY event when user arrives from email link
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") {
        setIsPasswordRecovery(true);
        setCurrentTab("update-password");
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const canManageFloodAlerts = Boolean(
    session &&
    !mustChangePassword &&
    !authChecking &&
    userSchoolId &&
    (userRole === "headmaster" ||
      userRole === "asset_teacher" ||
      userRole === "superadmin"),
  );

  const activePendingAlerts = canManageFloodAlerts ? pendingAlerts : [];
  const topAlert = getHighestSeverityAlert(activePendingAlerts);

  const canReviewMoveRequests = Boolean(
    session &&
    !mustChangePassword &&
    !authChecking &&
    userSchoolId &&
    userRole === "headmaster",
  );
  const activePendingMoveCount = canReviewMoveRequests ? pendingMoveCount : 0;

  const canManageDisposals = Boolean(
    session &&
    !mustChangePassword &&
    !authChecking &&
    userSchoolId &&
    userRole === "headmaster",
  );
  const activeActionableDisposalCount = canManageDisposals
    ? actionableDisposalCount
    : 0;
  const activeRecommendedDisposalCount = canManageDisposals
    ? recommendedDisposalCount
    : 0;

  const refreshActionableDisposalCount = useCallback(async () => {
    if (!canManageDisposals || !userSchoolId) return;
    const { actionableCount, recommendedCount } =
      await queryDisposalBadgeCounts(userSchoolId);
    setActionableDisposalCount(actionableCount);
    setRecommendedDisposalCount(recommendedCount);
  }, [canManageDisposals, userSchoolId]);

  const canSeeAuditBadge = Boolean(
    session &&
    !mustChangePassword &&
    !authChecking &&
    userSchoolId &&
    userRole === "asset_teacher",
  );
  const activePendingAuditCount = canSeeAuditBadge ? pendingAuditCount : 0;

  const refreshPendingAuditCount = useCallback(async () => {
    if (!canSeeAuditBadge || !userSchoolId) return;
    const count = await queryPendingAuditCount(userSchoolId);
    setPendingAuditCount(count);
  }, [canSeeAuditBadge, userSchoolId]);

  const refreshGlobalPendingAlerts = useCallback(async () => {
    if (!canManageFloodAlerts || !userSchoolId) return;
    const rows = await queryPendingFloodAlerts(userSchoolId);
    setPendingAlerts(rows);
  }, [canManageFloodAlerts, userSchoolId]);

  // Global pending flood-alert listener for Sidebar badge + sticky top banner
  useEffect(() => {
    if (!canManageFloodAlerts || !userSchoolId) return;
    let cancelled = false;

    async function loadPendingAlerts() {
      const rows = await queryPendingFloodAlerts(userSchoolId);
      if (!cancelled) setPendingAlerts(rows);
    }

    loadPendingAlerts();

    const channel = supabase
      .channel(`global-flood-alerts-${userSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "flood_alerts",
          filter: `school_id=eq.${userSchoolId}`,
        },
        () => {
          loadPendingAlerts();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [canManageFloodAlerts, userSchoolId]);

  // Global pending move-request count listener for Sidebar badge (Headmaster only)
  useEffect(() => {
    if (!canReviewMoveRequests || !userSchoolId) return;
    let cancelled = false;

    async function loadPendingMoveCount() {
      const count = await queryPendingMoveCount(userSchoolId);
      if (!cancelled) setPendingMoveCount(count);
    }

    loadPendingMoveCount();

    const channel = supabase
      .channel(`global-move-requests-${userSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "asset_move_requests",
          filter: `school_id=eq.${userSchoolId}`,
        },
        () => {
          loadPendingMoveCount();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [canReviewMoveRequests, userSchoolId]);

  // Global actionable disposal + teacher recommendation count listener (Headmaster only)
  useEffect(() => {
    if (!canManageDisposals || !userSchoolId) return;
    let cancelled = false;

    async function loadActionableDisposalCount() {
      const { actionableCount, recommendedCount } =
        await queryDisposalBadgeCounts(userSchoolId);
      if (!cancelled) {
        setActionableDisposalCount(actionableCount);
        setRecommendedDisposalCount(recommendedCount);
      }
    }

    loadActionableDisposalCount();

    const channel = supabase
      .channel(`global-asset-disposals-${userSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
          filter: `school_id=eq.${userSchoolId}`,
        },
        () => {
          loadActionableDisposalCount();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "log_history",
        },
        () => {
          loadActionableDisposalCount();
        },
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "asset_inspection",
        },
        () => {
          loadActionableDisposalCount();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [canManageDisposals, userSchoolId]);

  // Global pending audit count listener for Sidebar badge (Asset Teacher only)
  useEffect(() => {
    if (!canSeeAuditBadge || !userSchoolId) return;
    let cancelled = false;

    async function loadPendingAuditCount() {
      const count = await queryPendingAuditCount(userSchoolId);
      if (!cancelled) setPendingAuditCount(count);
    }

    loadPendingAuditCount();

    const channel = supabase
      .channel(`global-asset-audits-${userSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
          filter: `school_id=eq.${userSchoolId}`,
        },
        () => {
          loadPendingAuditCount();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [canSeeAuditBadge, userSchoolId]);

  const navigate = (tab) => {
    // Clean up URL path & recovery flag when returning to normal login
    if (tab === "login" && isPasswordRecovery) {
      setIsPasswordRecovery(false);
      window.history.replaceState({}, "", "/");
    }
    setCurrentTab(tab);
    setSidebarOpen(false);
  };

  // --- PASSWORD RECOVERY ROUTE (Takes priority even while Supabase holds temporary recovery session) ---
  if (isPasswordRecovery || currentTab === "update-password") {
    return <UpdatePassword navigate={navigate} />;
  }

  // --- UNAUTHENTICATED ROUTING ---
  if (!session) {
    if (currentTab === "forgot-password") {
      return <ForgotPassword navigate={navigate} />;
    }
    return <Auth onDemoLogin={handleDemoLogin} navigate={navigate} />;
  }

  // --- VERIFY ACCOUNT STATUS BEFORE SHOWING DASHBOARD ---
  if (authChecking) {
    return (
      <div className="min-h-screen w-full flex flex-col items-center justify-center bg-slate-50 gap-3">
        <div className="w-9 h-9 border-4 border-teal-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-semibold text-slate-600">
          Verifying account status...
        </p>
      </div>
    );
  }

  // --- ACCOUNT ACTIVATION GUARD (BLOCKS MAIN DASHBOARD UNTIL COMPLETE) ---
  if (mustChangePassword) {
    return (
      <AccountActivation
        session={session}
        onSessionUpdate={handleSessionUpdate}
        onActivationComplete={handleActivationComplete}
        onSignOut={handleSignOut}
      />
    );
  }

  const topTier = String(topAlert?.tier || "alert").toLowerCase();
  const bannerStyle =
    topTier === "danger"
      ? "bg-red-600 text-white border-b border-red-700"
      : topTier === "warning"
        ? "bg-orange-500 text-white border-b border-orange-600"
        : "bg-amber-400 text-slate-900 border-b border-amber-500";
  const bannerBadgeStyle =
    topTier === "alert"
      ? "bg-slate-900/15 text-slate-900 border-slate-900/20"
      : "bg-white/20 text-white border-white/30";
  const bannerButtonStyle =
    topTier === "alert"
      ? "bg-slate-900 hover:bg-slate-800 text-white"
      : "bg-white hover:bg-slate-100 text-slate-900";

  // --- MAIN UI RENDER (AUTHENTICATED) ---
  return (
    <div className="flex h-screen bg-slate-50 font-sans relative overflow-hidden">
      <Sidebar
        session={session}
        userRole={userRole}
        schoolId={userSchoolId}
        currentTab={currentTab}
        navigate={navigate}
        sidebarOpen={sidebarOpen}
        setSidebarOpen={setSidebarOpen}
        pendingAlertsCount={activePendingAlerts.length}
        pendingMoveCount={activePendingMoveCount}
        actionableDisposalCount={activeActionableDisposalCount}
        recommendedDisposalCount={activeRecommendedDisposalCount}
        pendingAuditCount={activePendingAuditCount}
      />

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 overflow-y-auto">
        <TopMobileBar setSidebarOpen={setSidebarOpen} />

        {/* GLOBAL STICKY PENDING FLOOD ALERT BANNER */}
        {activePendingAlerts.length > 0 &&
          topAlert &&
          currentTab !== "flood-alerts" && (
            <div
              className={`sticky top-14 md:top-0 z-20 px-4 md:px-10 py-2.5 shadow-sm ${bannerStyle}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2 min-w-0">
                  <BellAlertIcon className="w-5 h-5 shrink-0 animate-pulse" />
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${bannerBadgeStyle}`}
                  >
                    {topTier}
                  </span>
                  <span className="font-bold text-sm truncate">
                    {topAlert.station_name}
                  </span>
                  <span className="font-mono tabular-nums-ops text-xs font-semibold opacity-95">
                    {Number(topAlert.water_level_m).toFixed(2)}m / threshold{" "}
                    {Number(topAlert.threshold_m).toFixed(2)}m
                  </span>
                  <span className="tabular-nums-ops text-xs font-semibold opacity-90">
                    ({activePendingAlerts.length} pending)
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => navigate("flood-alerts")}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer shadow-xs shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ${
                    topTier === "alert"
                      ? "focus-visible:ring-slate-900"
                      : "focus-visible:ring-white"
                  } ${bannerButtonStyle}`}
                >
                  Review Alerts
                  <ArrowRightIcon className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

        <div className="p-4 md:p-10 pt-4 md:pt-16">
          {currentTab === "my-profile" && (
            <UserProfile
              session={session}
              onSessionUpdate={handleSessionUpdate}
              onSignOut={handleSignOut}
            />
          )}
          {currentTab === "super-dashboard" && <SuperAdminDashboard />}
          {currentTab === "flood-alerts" && (
            <FloodAlertsView
              schoolId={userSchoolId}
              userRole={userRole}
              onAlertsChanged={refreshGlobalPendingAlerts}
              onNavigate={navigate}
            />
          )}
          {currentTab === "telemetry-stations" && (
            <TelemetryStations schoolId={userSchoolId} userRole={userRole} />
          )}
          {currentTab === "admin-management" && (
            <AdminDashboard
              schoolId={userSchoolId}
              onNavigate={setCurrentTab}
            />
          )}
          {currentTab === "school" && (
            <SchoolProfile
              school_id={userSchoolId}
              userRole={userRole}
              navigate={navigate}
            />
          )}
          {currentTab === "evacuation-orders" && (
            <EvacuationTracker
              schoolId={userSchoolId}
              userRole={userRole}
              currentUserName={session?.full_name}
            />
          )}
          {currentTab === "asset-master-list" && (
            <AssetMasterList
              schoolId={userSchoolId}
              userRole={userRole}
              navigate={navigate}
              onDisposalsChanged={refreshActionableDisposalCount}
            />
          )}
          {currentTab === "assets-by-location" && (
            <AssetsByLocation schoolId={userSchoolId} />
          )}
          {currentTab === "asset-move-requests" && (
            <AssetMoveRequests schoolId={userSchoolId} userRole={userRole} />
          )}
          {currentTab === "asset-disposal" && (
            <AssetDisposalView
              schoolId={userSchoolId}
              userRole={userRole}
              onDisposalsChanged={refreshActionableDisposalCount}
            />
          )}
          {currentTab === "locations" && (
            <LocationManager user={session} schoolId={userSchoolId} />
          )}
          {currentTab === "asset-registration" && (
            <AssetRegistration
              user={session}
              schoolId={userSchoolId}
              userRole={userRole}
              navigate={navigate}
            />
          )}
          {currentTab === "web-audit" && (
            <WebAudit
              user={session}
              userRole={userRole}
              schoolId={userSchoolId}
              onAuditsChanged={() => {
                void refreshPendingAuditCount();
                if (canManageDisposals) void refreshActionableDisposalCount();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

export default App;
