import { useState, useEffect } from "react";
import { supabase } from "../supabaseClient";
import Badge from "./ui/Badge";
import Button from "./ui/Button";
import {
  MapPinIcon,
  QrCodeIcon,
  BuildingOfficeIcon,
  BuildingOffice2Icon,
  UsersIcon,
  ArchiveBoxIcon,
  ArchiveBoxXMarkIcon,
  PencilSquareIcon,
  ShieldCheckIcon,
  ArrowRightOnRectangleIcon,
  XMarkIcon,
  ExclamationTriangleIcon,
  ArrowsRightLeftIcon,
  BellAlertIcon,
  SignalIcon,
} from "@heroicons/react/24/outline";

const NAV_ITEMS = [
  {
    id: "super-dashboard",
    label: "Ministry Portal",
    icon: ShieldCheckIcon,
    allowedRoles: ["superadmin"],
  },
  {
    id: "evacuation-orders",
    label: "Evacuation Tasks",
    icon: ExclamationTriangleIcon,
    allowedRoles: ["headmaster", "asset_teacher", "standard_teacher"],
    requiresActiveEmergency: true,
  },
  {
    id: "asset-master-list",
    label: "Master Asset List",
    icon: ArchiveBoxIcon,
    allowedRoles: ["headmaster", "asset_teacher", "standard_teacher"],
  },
  {
    id: "flood-alerts",
    label: "Flood Alerts",
    icon: BellAlertIcon,
    allowedRoles: ["headmaster", "asset_teacher", "superadmin"],
    requiresSchoolId: true,
  },
  {
    id: "telemetry-stations",
    label: "Telemetry Stations",
    icon: SignalIcon,
    allowedRoles: ["headmaster", "asset_teacher", "standard_teacher"],
  },
  {
    id: "assets-by-location",
    label: "Assets by Location",
    icon: BuildingOffice2Icon,
    allowedRoles: ["headmaster", "asset_teacher"],
  },
  {
    id: "asset-move-requests",
    label: "Request Asset Move",
    icon: ArrowsRightLeftIcon,
    // A Standard Teacher asks the Asset Teacher in person.
    allowedRoles: ["headmaster", "asset_teacher", "superadmin"],
  },
  {
    id: "asset-disposal",
    label: "Asset Disposal",
    icon: ArchiveBoxXMarkIcon,
    allowedRoles: ["headmaster"],
  },
  {
    id: "asset-registration",
    label: "Asset Registration",
    icon: PencilSquareIcon,
    allowedRoles: ["headmaster", "asset_teacher"],
  },
  {
    id: "locations",
    label: "Location Manager",
    icon: MapPinIcon,
    allowedRoles: [
      "superadmin",
      "headmaster",
      "asset_teacher",
      "standard_teacher",
    ],
  },
  {
    id: "web-audit",
    label: "Asset Audit",
    icon: QrCodeIcon,
    allowedRoles: ["headmaster", "asset_teacher", "standard_teacher"],
  },
  {
    id: "school",
    label: "School Profile",
    icon: BuildingOfficeIcon,
    allowedRoles: ["headmaster", "asset_teacher", "standard_teacher"],
  },
  {
    id: "admin-management",
    label: "Manage School Staff",
    icon: UsersIcon,
    allowedRoles: ["headmaster"],
    hasDivider: true,
  },
];

function readCachedEmergencyStatus(schoolId) {
  if (!schoolId || typeof window === "undefined") {
    return { active: false, isDraft: false };
  }

  try {
    const raw = window.localStorage.getItem(
      `arus_sams_evacuation_cache_${schoolId}`,
    );
    if (!raw) return { active: false, isDraft: false };

    const parsed = JSON.parse(raw);
    const orders = Array.isArray(parsed?.orders) ? parsed.orders : [];
    const hasActiveOrders = orders.some((o) =>
      ["pending", "in_progress"].includes(o?.status),
    );
    const isDraft =
      Boolean(parsed?.isOfflineDraft) ||
      orders.some((o) => Boolean(o?.is_offline_draft));

    return {
      active: hasActiveOrders,
      isDraft: hasActiveOrders && isDraft,
    };
  } catch {
    return { active: false, isDraft: false };
  }
}

// Pure async helper outside component (prevents ESLint set-state-in-effect warnings)
async function fetchActiveEmergencyStatus(schoolId) {
  const cached = readCachedEmergencyStatus(schoolId);

  // Skip the network check while offline so we don't spam ERR_INTERNET_DISCONNECTED
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return cached;
  }

  // If a local draft is currently waiting to be reconciled, keep showing it as a draft
  if (cached.isDraft) {
    return cached;
  }

  try {
    const { count, error } = await supabase
      .from("evacuation_orders")
      .select("*", { count: "exact", head: true })
      .eq("school_id", schoolId)
      .in("status", ["pending", "in_progress"]);

    if (error) return cached;
    const isActive = (count ?? 0) > 0;
    if (!isActive && typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(`arus_sams_evacuation_cache_${schoolId}`);
      } catch {
        // Ignore storage cleanup errors
      }
    }
    return { active: isActive, isDraft: false };
  } catch {
    return cached;
  }
}

export default function Sidebar({
  session,
  userRole,
  schoolId,
  currentTab,
  navigate,
  handleSignOut,
  sidebarOpen,
  setSidebarOpen,
  pendingAlertsCount = 0,
  pendingMoveCount = 0,
  actionableDisposalCount = 0,
  pendingAuditCount = 0,
}) {
  const role = session?.role || userRole || "";
  const activeSchoolId = schoolId || session?.school_id;
  const [emergencyState, setEmergencyState] = useState({
    active: false,
    isDraft: false,
  });

  useEffect(() => {
    if (!activeSchoolId) return;
    let ignore = false;

    const refreshStatus = () => {
      fetchActiveEmergencyStatus(activeSchoolId).then((nextState) => {
        if (!ignore) setEmergencyState(nextState);
      });
    };

    refreshStatus();

    window.addEventListener("evacuation_generated", refreshStatus);
    window.addEventListener("evacuation_reset", refreshStatus);
    window.addEventListener("online", refreshStatus);
    window.addEventListener("offline", refreshStatus);
    window.addEventListener("storage", refreshStatus);

    const channel = supabase
      .channel(`emergency-status-${activeSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "evacuation_orders",
          filter: `school_id=eq.${activeSchoolId}`,
        },
        () => {
          refreshStatus();
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      window.removeEventListener("evacuation_generated", refreshStatus);
      window.removeEventListener("evacuation_reset", refreshStatus);
      window.removeEventListener("online", refreshStatus);
      window.removeEventListener("offline", refreshStatus);
      window.removeEventListener("storage", refreshStatus);
      supabase.removeChannel(channel);
    };
  }, [activeSchoolId]);

  const visibleNavItems = NAV_ITEMS.filter((item) => {
    const hasRole = item.allowedRoles.includes(role);
    if (!hasRole) return false;
    if (item.requiresSchoolId && !activeSchoolId) return false;
    if (item.requiresActiveEmergency && !emergencyState.active) return false;
    return true;
  });

  const handleNavClick = (tabId) => {
    navigate(tabId);
    if (setSidebarOpen) setSidebarOpen(false);
  };

  return (
    <>
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-20 md:hidden transition-opacity"
          onClick={() => setSidebarOpen(false)}
        />
      )}
      <aside
        className={`fixed md:static inset-y-0 left-0 w-72 bg-slate-900 text-white p-6 flex flex-col justify-between shadow-2xl border-r border-slate-800/80 z-30 transform transition-transform duration-300 ease-out ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        } md:translate-x-0`}
      >
        <div className="space-y-6 overflow-y-auto pr-1">
          {/* Brand & Profile Card */}
          <div className="border-b border-slate-800 pb-6">
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-teal-400" />
                <h1 className="font-display text-2xl font-extrabold tracking-tight text-teal-400">
                  Arus-SAMS
                </h1>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Close navigation menu"
                className="md:hidden text-slate-300 hover:text-white hover:bg-slate-800 p-1.5 rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400"
              >
                <XMarkIcon className="w-6 h-6" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleNavClick("my-profile")}
              className={`w-full flex items-center gap-3 p-3 rounded-lg border transition-colors text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                currentTab === "my-profile"
                  ? "bg-slate-800 border-teal-400"
                  : "bg-slate-800/40 border-slate-700/80 hover:bg-slate-800 hover:border-slate-600"
              }`}
            >
              {session?.profile_pic ? (
                <img
                  src={session.profile_pic}
                  alt="Profile"
                  className="w-10 h-10 rounded-full object-cover border border-slate-500 shrink-0"
                />
              ) : (
                <div className="w-10 h-10 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-white font-bold border border-teal-400/50 shadow-inner shrink-0">
                  {session?.full_name
                    ? session.full_name.charAt(0).toUpperCase()
                    : "U"}
                </div>
              )}
              <div className="overflow-hidden flex-1">
                <p className="text-sm font-bold text-white truncate mb-1">
                  {session?.full_name || "System User"}
                </p>
                <Badge
                  variant={
                    role.toLowerCase() === "superadmin" ? "brand" : "success"
                  }
                >
                  {role.replaceAll("_", " ")}
                </Badge>
              </div>
            </button>
          </div>

          {/* Navigation Links */}
          <nav className="space-y-1.5">
            {visibleNavItems.map((item) => {
              const isActive = currentTab === item.id;
              const isEmergency = item.requiresActiveEmergency;
              const isDraftEmergency = isEmergency && emergencyState.isDraft;

              return (
                <div
                  key={item.id}
                  className={
                    item.hasDivider ? "border-t border-slate-800 mt-4 pt-4" : ""
                  }
                >
                  <button
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center justify-between w-full text-left px-3.5 py-2.5 rounded-md border-l-4 text-sm transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400 ${
                      isActive
                        ? isDraftEmergency
                          ? "bg-amber-700 font-semibold text-white border-amber-300"
                          : isEmergency
                            ? "bg-red-700 font-semibold text-white border-red-300"
                            : "bg-slate-800 font-semibold text-white border-teal-400"
                        : isDraftEmergency
                          ? "bg-amber-950/50 text-amber-200 hover:bg-amber-900/60 border-amber-600 font-semibold"
                          : isEmergency
                            ? "bg-red-950/50 text-red-200 hover:bg-red-900/60 border-red-600 font-semibold"
                            : "text-slate-300 hover:bg-slate-800/80 hover:text-white border-transparent font-medium"
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <item.icon
                        className={`w-5 h-5 shrink-0 ${
                          isEmergency
                            ? isActive
                              ? "text-white animate-pulse"
                              : isDraftEmergency
                                ? "text-amber-300 animate-pulse"
                                : "text-red-300 animate-pulse"
                            : isActive
                              ? "text-teal-300"
                              : "text-slate-400"
                        }`}
                      />
                      <span>{item.label}</span>
                    </span>
                    {isEmergency && (
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider text-white px-2 py-0.5 rounded-full border ${
                          isDraftEmergency
                            ? "bg-amber-600 border-amber-400/40"
                            : "bg-red-600 border-red-400/40"
                        }`}
                      >
                        {isDraftEmergency ? "Draft" : "Live"}
                      </span>
                    )}
                    {item.id === "flood-alerts" && pendingAlertsCount > 0 && (
                      <span className="bg-red-600 text-white text-[11px] font-bold tabular-nums-ops px-2 py-0.5 rounded-full min-w-[22px] text-center shadow-xs">
                        {pendingAlertsCount}
                      </span>
                    )}
                    {item.id === "asset-move-requests" &&
                      role === "headmaster" &&
                      pendingMoveCount > 0 && (
                        <span className="bg-amber-500 text-slate-950 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full min-w-[22px] text-center shrink-0 shadow-xs">
                          {pendingMoveCount}
                        </span>
                      )}
                    {item.id === "asset-disposal" &&
                      role === "headmaster" &&
                      actionableDisposalCount > 0 && (
                        <span className="bg-emerald-500 text-slate-950 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full min-w-[22px] text-center shrink-0 shadow-xs">
                          {actionableDisposalCount}
                        </span>
                      )}
                    {item.id === "web-audit" &&
                      role === "asset_teacher" &&
                      pendingAuditCount > 0 && (
                        <span className="bg-amber-500 text-slate-950 text-[11px] font-bold tabular-nums px-2 py-0.5 rounded-full min-w-[22px] text-center shrink-0 shadow-xs">
                          {pendingAuditCount}
                        </span>
                      )}
                  </button>
                </div>
              );
            })}
          </nav>
        </div>

        {/* Sign Out Footer */}
        <div className="pt-6 border-t border-slate-800 shrink-0">
          <Button
            variant="danger"
            className="w-full flex items-center justify-center gap-2"
            onClick={handleSignOut}
          >
            <ArrowRightOnRectangleIcon className="w-5 h-5" />
            Sign Out
          </Button>
        </div>
      </aside>
    </>
  );
}
