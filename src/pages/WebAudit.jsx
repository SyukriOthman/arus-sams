import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";
import {
  CameraIcon,
  PhotoIcon,
  PencilSquareIcon,
  ClipboardDocumentListIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
  QrCodeIcon,
  XMarkIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  CalendarDaysIcon,
  PaperAirplaneIcon,
} from "@heroicons/react/24/outline";
import { supabase } from "../supabaseClient";
import Card from "../components/ui/Card";
import Button from "../components/ui/Button";
import Badge from "../components/ui/Badge";
import Input from "../components/ui/Input";
import Textarea from "../components/ui/Textarea";
import Select from "../components/ui/Select";
import PageHeader from "../components/ui/PageHeader";
import {
  isDisposalLockedStatus,
  formatDisposalRecommendationLog,
} from "../utils/disposalRecommendations";
import { notifyDisposalEvent } from "../utils/disposalNotifications";

const CONDITIONS = [
  { value: "Good", label: "Good - Baik", badge: "active" },
  {
    value: "Needs Maintenance",
    label: "Needs Maintenance - Perlu Penyelenggaraan",
    badge: "alert",
  },
  { value: "Damaged", label: "Damaged - Rosak", badge: "danger" },
  { value: "Missing", label: "Missing - Hilang", badge: "warning" },
  {
    value: "Recommended for Disposal",
    label: "For Disposal - Dicadang Pelupusan",
    badge: "neutral",
  },
];

const USAGE_OPTIONS = [
  {
    value: "In Use",
    label: "In Use",
    desc: "Sedang Digunakan",
    dot: "bg-emerald-500",
  },
  {
    value: "Not In Use",
    label: "Not In Use",
    desc: "Tidak Digunakan",
    dot: "bg-slate-400",
  },
];

const INPUT_TABS = [
  { key: "manual", Icon: PencilSquareIcon, label: "Type ID" },
  { key: "upload", Icon: PhotoIcon, label: "Upload QR" },
  { key: "camera", Icon: CameraIcon, label: "Camera" },
];

const CONDITION_BADGE_VARIANT = {
  Good: "active",
  "Needs Maintenance": "alert",
  Damaged: "danger",
  Missing: "warning",
  "Recommended for Disposal": "neutral",
};

function buildLocationPath(locationId, allLocations) {
  if (!locationId || !allLocations.length) return "Unassigned";
  const map = {};
  allLocations.forEach((l) => {
    map[l.location_id] = l;
  });
  const parts = [];
  let cur = map[locationId];
  while (cur) {
    parts.unshift(cur.location_name);
    cur = cur.parent_location_id ? map[cur.parent_location_id] : null;
  }
  return parts.join(" › ") || "Unassigned";
}

function getShortLocationName(locationId, allLocations) {
  if (!locationId || !allLocations.length) return "Unassigned";
  const found = allLocations.find((l) => l.location_id === locationId);
  return found?.location_name || "Unassigned";
}

function formatShortDate(value) {
  if (!value) return null;
  return new Date(value).toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function normalizeUuid(value) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

const EXCLUDED_AUDIT_STATUSES = ["Disposed", "Lost", "Disposal Approved"];

const OUTCOME_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

function getOutcomeStatusDisplay(status) {
  switch (status) {
    case "Active":
      return { label: "Operational", variant: "active" };
    case "Under Maintenance":
      return { label: "Maintenance", variant: "alert" };
    case "Broken":
      return { label: "Broken", variant: "danger" };
    case "Lost":
      return { label: "Lost", variant: "warning" };
    case "Disposed":
      return { label: "Disposed", variant: "danger" };
    case "Disposal Requested":
      return { label: "Disposal Requested", variant: "warning" };
    case "Disposal Approved":
      return { label: "Disposal Approved", variant: "success" };
    case "Disposal Rejected":
    case "Rejected":
      return { label: "Disposal Rejected", variant: "danger" };
    default:
      return { label: status || "Unknown", variant: "neutral" };
  }
}

// Overrides unlayered global max-width: 240px in index.css so <colgroup> widths hold
const CELL_UNLOCK = { maxWidth: "none" };

function getQuarterInfo(referenceDate = new Date()) {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const quarter = Math.floor(month / 3) + 1;
  const quarterStart = new Date(year, (quarter - 1) * 3, 1, 0, 0, 0, 0);
  const quarterEnd = new Date(year, quarter * 3, 0, 23, 59, 59, 999);
  const todayStart = new Date(year, month, referenceDate.getDate(), 0, 0, 0, 0);
  const endDayStart = new Date(
    quarterEnd.getFullYear(),
    quarterEnd.getMonth(),
    quarterEnd.getDate(),
    0,
    0,
    0,
    0,
  );
  const daysLeft = Math.max(
    1,
    Math.round((endDayStart.getTime() - todayStart.getTime()) / 86400000) + 1,
  );

  return { quarter, year, quarterStart, quarterEnd, daysLeft };
}

async function fetchPendingAuditRequests(schoolId) {
  if (!schoolId) {
    return {
      allAssets: [],
      pendingAssets: [],
      locations: [],
      lastAuditedMap: {},
      lastConditionMap: {},
    };
  }

  const [assetsRes, locsRes] = await Promise.all([
    supabase
      .from("assets")
      .select(
        "asset_id, asset_name, registration_no, qr_code_id, category, status, csp_height, location_id, created_at, audit_requested_by, audit_requested_at",
      )
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
    supabase
      .from("locations")
      .select("location_id, location_name, parent_location_id")
      .eq("school_id", schoolId),
  ]);

  const allAssets = assetsRes.data || [];
  const pendingAssets = allAssets.filter((a) => a.status === "Audit Requested");
  const inspectionAssetIds = allAssets
    .filter(
      (a) =>
        !EXCLUDED_AUDIT_STATUSES.includes(a.status) ||
        Boolean(a.audit_requested_by),
    )
    .map((a) => a.asset_id);
  const locations = locsRes.data || [];
  const lastAuditedMap = {};
  const lastConditionMap = {};

  if (inspectionAssetIds.length > 0) {
    const { data: inspections } = await supabase
      .from("asset_inspection")
      .select("asset_id, verified_at, asset_condition")
      .in("asset_id", inspectionAssetIds)
      .order("verified_at", { ascending: false });

    (inspections || []).forEach((row) => {
      if (!lastAuditedMap[row.asset_id] && row.verified_at) {
        lastAuditedMap[row.asset_id] = row.verified_at;
      }
      if (!lastConditionMap[row.asset_id] && row.asset_condition) {
        lastConditionMap[row.asset_id] = row.asset_condition;
      }
    });
  }

  return {
    allAssets,
    pendingAssets,
    locations,
    lastAuditedMap,
    lastConditionMap,
  };
}

function QrScannerBox({ onDecoded, onClose, lastScannedCode }) {
  const containerId = "audit-qr-reader";
  const [errorMsg, setErrorMsg] = useState("");
  const lastDecodedRef = useRef({ code: "", at: 0 });
  const onDecodedRef = useRef(onDecoded);

  useEffect(() => {
    onDecodedRef.current = onDecoded;
  }, [onDecoded]);

  useEffect(() => {
    let cancelled = false;
    let html5QrCode = null;
    let startPromise = null;

    const safeStopAndClear = async (instance) => {
      if (!instance) return;
      try {
        const state = instance.getState?.();
        if (
          state === Html5QrcodeScannerState.SCANNING ||
          state === Html5QrcodeScannerState.PAUSED
        ) {
          await instance.stop();
        }
      } catch {
        // Ignore if scanner already stopped
      }
      try {
        await instance.clear();
      } catch {
        // Ignore DOM cleanup errors
      }
    };

    const startScanner = async () => {
      try {
        const el = document.getElementById(containerId);
        if (!el || cancelled) return;

        html5QrCode = new Html5Qrcode(containerId);
        startPromise = html5QrCode.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decodedText) => {
            if (cancelled) return;
            const normalized = decodedText.trim().toUpperCase();
            const now = Date.now();
            if (
              lastDecodedRef.current.code === normalized &&
              now - lastDecodedRef.current.at < 2500
            ) {
              return;
            }
            lastDecodedRef.current = { code: normalized, at: now };
            onDecodedRef.current(normalized);
          },
          () => {},
        );

        await startPromise;
        if (cancelled) {
          await safeStopAndClear(html5QrCode);
        }
      } catch (err) {
        if (cancelled) return;
        const isInsecureContext =
          typeof window !== "undefined" &&
          !window.isSecureContext &&
          window.location.hostname !== "localhost";

        setErrorMsg(
          isInsecureContext
            ? "Camera access requires HTTPS or localhost. Use Type ID or Upload QR instead."
            : err?.message ||
                "Could not start camera. Check browser permissions or use Type ID.",
        );
      }
    };

    const rafId = requestAnimationFrame(() => {
      void startScanner();
    });

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      const instance = html5QrCode;
      html5QrCode = null;
      if (instance) {
        const pending = startPromise
          ? startPromise.catch(() => {})
          : Promise.resolve();
        pending.finally(() => {
          void safeStopAndClear(instance);
        });
      }
    };
  }, []);

  return (
    <div className="p-4 border border-slate-200 rounded-xl bg-slate-50 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-800">
          <QrCodeIcon className="w-5 h-5 text-teal-600 shrink-0" />
          <span>QR Camera Scanner</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg hover:bg-slate-200 text-slate-500 transition-colors"
          title="Close camera"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      {lastScannedCode && !errorMsg && (
        <div className="text-xs text-teal-800 bg-teal-50 border border-teal-200 rounded-lg px-3 py-1.5 font-medium">
          Last scanned:{" "}
          <span className="font-mono font-bold">{lastScannedCode}</span>
        </div>
      )}

      {errorMsg ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      ) : (
        <div
          id={containerId}
          className="w-full max-w-sm mx-auto min-h-60 overflow-hidden rounded-xl bg-slate-900"
        />
      )}
    </div>
  );
}

export default function WebAudit({
  user,
  userRole,
  schoolId,
  onAuditsChanged,
}) {
  const [inputTab, setInputTab] = useState("manual");
  const [manualInput, setManualInput] = useState("");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [lastScannedCode, setLastScannedCode] = useState("");

  const [uploadError, setUploadError] = useState(null);
  const [uploadLoading, setUploadLoading] = useState(false);

  const [asset, setAsset] = useState(null);
  const [assetLoading, setAssetLoading] = useState(false);
  const [assetError, setAssetError] = useState(null);
  const [locationPath, setLocationPath] = useState("");

  const [usageStatus, setUsageStatus] = useState("");
  const [physicalCondition, setPhysicalCondition] = useState("");
  const [remarks, setRemarks] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  const [submitted, setSubmitted] = useState(null);

  const [recentAudits, setRecentAudits] = useState([]);
  const [allAssets, setAllAssets] = useState([]);
  const [pendingAuditAssets, setPendingAuditAssets] = useState([]);
  const [pendingLoading, setPendingLoading] = useState(false);
  const [auditLocations, setAuditLocations] = useState([]);
  const [lastAuditedMap, setLastAuditedMap] = useState({});
  const [lastConditionMap, setLastConditionMap] = useState({});
  const [outcomeCutoffMs, setOutcomeCutoffMs] = useState(
    () => Date.now() - OUTCOME_WINDOW_MS,
  );
  const [outcomesOpenOverride, setOutcomesOpenOverride] = useState(null);

  // Room filter, Request for Audit picker, QR room quick-filter & Quarterly Plan state
  const [selectedRoomFilter, setSelectedRoomFilter] = useState("all");
  const [roomSearch, setRoomSearch] = useState("");
  const [requestScopeOverride, setRequestScopeOverride] = useState(null);
  const [requestAssetId, setRequestAssetId] = useState("");
  const [requestingAudit, setRequestingAudit] = useState(false);
  const [requestFeedback, setRequestFeedback] = useState(null);
  const [requestingSelectedAudit, setRequestingSelectedAudit] = useState(false);
  const [selectedAssetRequestFeedback, setSelectedAssetRequestFeedback] =
    useState(null);
  const [lookupRoomId, setLookupRoomId] = useState("");
  const [expandedRooms, setExpandedRooms] = useState({});
  const [resolvedAuthUserId, setResolvedAuthUserId] = useState(null);
  const [assetActionMode, setAssetActionMode] = useState("inspect");

  const fileScannerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    supabase.auth
      .getUser()
      .then(({ data }) => {
        if (!cancelled) {
          setResolvedAuthUserId(data?.user?.id || null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setResolvedAuthUserId(null);
        }
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const userId =
    user?.id ||
    user?.auth_user_id ||
    user?.staff_id ||
    user?.user?.id ||
    resolvedAuthUserId ||
    null;

  const currentUserIds = useMemo(
    () =>
      new Set(
        [
          user?.id,
          user?.auth_user_id,
          user?.staff_id,
          user?.user?.id,
          resolvedAuthUserId,
        ]
          .map(normalizeUuid)
          .filter(Boolean),
      ),
    [
      user?.id,
      user?.auth_user_id,
      user?.staff_id,
      user?.user?.id,
      resolvedAuthUserId,
    ],
  );
  const activeSchoolId = schoolId || user?.school_id;
  const normalizedRole = (userRole || user?.role || "").toLowerCase().trim();
  const isAssetTeacher = normalizedRole === "asset_teacher";
  const isHeadmaster = normalizedRole === "headmaster";
  const canViewAllRequests = isHeadmaster || isAssetTeacher;
  const requestScope = canViewAllRequests
    ? (requestScopeOverride ?? (isAssetTeacher ? "all" : "mine"))
    : "mine";
  const auditQueueHeading = isAssetTeacher
    ? "Pending Audit Requests"
    : isHeadmaster && requestScope === "all"
      ? "Audit Requests"
      : "Your Audit Requests";
  const canRequestAudit =
    normalizedRole === "standard_teacher" ||
    normalizedRole === "headmaster" ||
    normalizedRole === "asset_teacher";

  const fetchRecentAudits = useCallback(
    async (staffId = userId) => {
      if (!staffId) return;
      const today = new Date().toISOString().split("T")[0];
      const { data } = await supabase
        .from("asset_inspection")
        .select(
          "asset_condition, usage_status, inspection_time, assets(asset_name, qr_code_id)",
        )
        .eq("staff_id", staffId)
        .gte("inspection_date", today)
        .order("verified_at", { ascending: false })
        .limit(8);
      if (data) setRecentAudits(data);
    },
    [userId],
  );

  const refreshPendingAudits = useCallback(async () => {
    if (!activeSchoolId) return;
    setPendingLoading(true);
    try {
      const res = await fetchPendingAuditRequests(activeSchoolId);
      setAllAssets(res.allAssets);
      setPendingAuditAssets(res.pendingAssets);
      setAuditLocations(res.locations);
      setLastAuditedMap(res.lastAuditedMap);
      setLastConditionMap(res.lastConditionMap);
      setOutcomeCutoffMs(Date.now() - OUTCOME_WINDOW_MS);
    } finally {
      setPendingLoading(false);
    }
  }, [activeSchoolId]);

  useEffect(() => {
    if (!userId) return;
    queueMicrotask(() => {
      void fetchRecentAudits(userId);
    });
  }, [userId, fetchRecentAudits]);

  useEffect(() => {
    if (!activeSchoolId) return;
    let ignore = false;

    async function loadPending() {
      setPendingLoading(true);
      try {
        const res = await fetchPendingAuditRequests(activeSchoolId);
        if (ignore) return;
        setAllAssets(res.allAssets);
        setPendingAuditAssets(res.pendingAssets);
        setAuditLocations(res.locations);
        setLastAuditedMap(res.lastAuditedMap);
        setLastConditionMap(res.lastConditionMap);
      } finally {
        if (!ignore) setPendingLoading(false);
      }
    }

    void loadPending();

    const channel = supabase
      .channel(`web-audit-pending-${activeSchoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
          filter: `school_id=eq.${activeSchoolId}`,
        },
        () => {
          void loadPending();
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      supabase.removeChannel(channel);
    };
  }, [activeSchoolId]);

  const eligibleAssets = useMemo(
    () => allAssets.filter((a) => !EXCLUDED_AUDIT_STATUSES.includes(a.status)),
    [allAssets],
  );

  const roomOptions = useMemo(() => {
    const map = new Map();
    eligibleAssets.forEach((item) => {
      const key =
        item.location_id !== null && item.location_id !== undefined
          ? String(item.location_id)
          : "unassigned";
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: getShortLocationName(item.location_id, auditLocations),
          fullPath: buildLocationPath(item.location_id, auditLocations),
        });
      }
    });
    return Array.from(map.values()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
  }, [eligibleAssets, auditLocations]);

  const matchesRoomAndQuery = useCallback(
    (item) => {
      const itemRoomKey =
        item.location_id !== null && item.location_id !== undefined
          ? String(item.location_id)
          : "unassigned";
      if (selectedRoomFilter !== "all" && itemRoomKey !== selectedRoomFilter) {
        return false;
      }
      const query = roomSearch.trim().toLowerCase();
      if (!query) return true;
      const roomName = getShortLocationName(item.location_id, auditLocations);
      const roomPath = buildLocationPath(item.location_id, auditLocations);
      return (
        (item.asset_name || "").toLowerCase().includes(query) ||
        (item.qr_code_id || "").toLowerCase().includes(query) ||
        (item.asset_id || "").toLowerCase().includes(query) ||
        roomName.toLowerCase().includes(query) ||
        roomPath.toLowerCase().includes(query)
      );
    },
    [selectedRoomFilter, roomSearch, auditLocations],
  );

  const filteredPendingAuditAssets = useMemo(
    () => pendingAuditAssets.filter(matchesRoomAndQuery),
    [pendingAuditAssets, matchesRoomAndQuery],
  );

  const myPendingAuditAssets = useMemo(
    () =>
      filteredPendingAuditAssets.filter((item) => {
        const requesterId = normalizeUuid(item.audit_requested_by);
        return Boolean(requesterId) && currentUserIds.has(requesterId);
      }),
    [filteredPendingAuditAssets, currentUserIds],
  );

  const myTotalPendingCount = useMemo(
    () =>
      pendingAuditAssets.filter((item) => {
        const requesterId = normalizeUuid(item.audit_requested_by);
        return Boolean(requesterId) && currentUserIds.has(requesterId);
      }).length,
    [pendingAuditAssets, currentUserIds],
  );

  const headerPendingCount = canViewAllRequests
    ? pendingAuditAssets.length
    : myTotalPendingCount;

  const nullRequesterPendingAssets = useMemo(
    () =>
      filteredPendingAuditAssets.filter(
        (item) => !normalizeUuid(item.audit_requested_by),
      ),
    [filteredPendingAuditAssets],
  );

  const nullRequesterPendingCount = nullRequesterPendingAssets.length;

  useEffect(() => {
    if (!import.meta.env.DEV || nullRequesterPendingCount === 0) return;
    console.warn(
      `[WebAudit] ${nullRequesterPendingCount} pending "Audit Requested" row(s) have audit_requested_by = null.`,
      {
        resolvedUserId: userId,
        affectedAssetIds: nullRequesterPendingAssets.map((a) => a.asset_id),
      },
    );
  }, [nullRequesterPendingCount, nullRequesterPendingAssets, userId]);

  const displayedPendingAuditAssets = useMemo(
    () =>
      requestScope === "mine"
        ? myPendingAuditAssets
        : filteredPendingAuditAssets,
    [requestScope, myPendingAuditAssets, filteredPendingAuditAssets],
  );

  const allRecentRequestOutcomes = useMemo(() => {
    return allAssets
      .filter((item) => {
        if (item.status === "Audit Requested") return false;
        if (!normalizeUuid(item.audit_requested_by)) return false;
        if (!item.audit_requested_at) return false;
        const requestedMs = Date.parse(item.audit_requested_at);
        if (!Number.isFinite(requestedMs) || requestedMs < outcomeCutoffMs) {
          return false;
        }
        return matchesRoomAndQuery(item);
      })
      .sort((a, b) => {
        const aMs =
          Date.parse(lastAuditedMap[a.asset_id] || a.audit_requested_at) || 0;
        const bMs =
          Date.parse(lastAuditedMap[b.asset_id] || b.audit_requested_at) || 0;
        return bMs - aMs;
      });
  }, [allAssets, outcomeCutoffMs, matchesRoomAndQuery, lastAuditedMap]);

  const myRecentRequestOutcomes = useMemo(
    () =>
      allRecentRequestOutcomes.filter((item) => {
        const requesterId = normalizeUuid(item.audit_requested_by);
        return Boolean(requesterId) && currentUserIds.has(requesterId);
      }),
    [allRecentRequestOutcomes, currentUserIds],
  );

  const displayedRequestOutcomes = useMemo(() => {
    if (isHeadmaster && requestScope === "all") {
      return allRecentRequestOutcomes;
    }
    return myRecentRequestOutcomes;
  }, [
    isHeadmaster,
    requestScope,
    allRecentRequestOutcomes,
    myRecentRequestOutcomes,
  ]);

  const outcomesHeading =
    isHeadmaster && requestScope === "all"
      ? "Recent Request Outcomes (Last 30 Days)"
      : "Your Recent Request Outcomes (Last 30 Days)";

  const showOutcomesBody = isAssetTeacher
    ? (outcomesOpenOverride ?? myRecentRequestOutcomes.length > 0)
    : true;

  const requestableAssets = useMemo(
    () =>
      eligibleAssets.filter(
        (item) =>
          item.status !== "Audit Requested" && matchesRoomAndQuery(item),
      ),
    [eligibleAssets, matchesRoomAndQuery],
  );

  const lookupRoomAssets = useMemo(() => {
    if (!lookupRoomId) return [];
    return eligibleAssets.filter((item) => {
      const key =
        item.location_id !== null && item.location_id !== undefined
          ? String(item.location_id)
          : "unassigned";
      return key === lookupRoomId;
    });
  }, [eligibleAssets, lookupRoomId]);

  const quarterlyPlan = useMemo(() => {
    const { quarter, year, quarterStart, daysLeft } = getQuarterInfo();
    const quarterStartMs = quarterStart.getTime();

    let completedCount = 0;
    const roomMap = new Map();

    eligibleAssets.forEach((item) => {
      const lastVerified = lastAuditedMap[item.asset_id] || null;
      const lastVerifiedMs = lastVerified
        ? new Date(lastVerified).getTime()
        : 0;
      const doneThisQuarter = Boolean(
        lastVerified && lastVerifiedMs >= quarterStartMs,
      );

      if (doneThisQuarter) completedCount += 1;

      const roomKey =
        item.location_id !== null && item.location_id !== undefined
          ? String(item.location_id)
          : "unassigned";

      if (!roomMap.has(roomKey)) {
        roomMap.set(roomKey, {
          key: roomKey,
          roomName: getShortLocationName(item.location_id, auditLocations),
          fullPath: buildLocationPath(item.location_id, auditLocations),
          total: 0,
          done: 0,
          remaining: 0,
          requestedCount: 0,
          neverAuditedCount: 0,
          overdueCount: 0,
          remainingAssets: [],
        });
      }

      const group = roomMap.get(roomKey);
      group.total += 1;
      if (item.status === "Audit Requested") {
        group.requestedCount += 1;
      }

      if (doneThisQuarter) {
        group.done += 1;
      } else {
        group.remaining += 1;
        if (!lastVerified) {
          group.neverAuditedCount += 1;
        } else {
          group.overdueCount += 1;
        }
        group.remainingAssets.push({
          ...item,
          lastVerified,
          lastVerifiedMs,
        });
      }
    });

    const query = roomSearch.trim().toLowerCase();
    const rooms = Array.from(roomMap.values())
      .map((room) => {
        room.remainingAssets.sort((a, b) => {
          const aReq = a.status === "Audit Requested" ? 1 : 0;
          const bReq = b.status === "Audit Requested" ? 1 : 0;
          if (aReq !== bReq) return bReq - aReq;
          const aNever = !a.lastVerified ? 1 : 0;
          const bNever = !b.lastVerified ? 1 : 0;
          if (aNever !== bNever) return bNever - aNever;
          return a.lastVerifiedMs - b.lastVerifiedMs;
        });
        return room;
      })
      .filter((room) => {
        if (selectedRoomFilter !== "all" && room.key !== selectedRoomFilter) {
          return false;
        }
        if (!query) return true;
        if (
          room.roomName.toLowerCase().includes(query) ||
          room.fullPath.toLowerCase().includes(query)
        ) {
          return true;
        }
        return room.remainingAssets.some(
          (a) =>
            (a.asset_name || "").toLowerCase().includes(query) ||
            (a.qr_code_id || "").toLowerCase().includes(query) ||
            (a.asset_id || "").toLowerCase().includes(query),
        );
      });

    rooms.sort((a, b) => {
      const aHasReq = a.requestedCount > 0 ? 1 : 0;
      const bHasReq = b.requestedCount > 0 ? 1 : 0;
      if (aHasReq !== bHasReq) return bHasReq - aHasReq;
      if (a.requestedCount !== b.requestedCount) {
        return b.requestedCount - a.requestedCount;
      }
      const aHasRemaining = a.remaining > 0 ? 1 : 0;
      const bHasRemaining = b.remaining > 0 ? 1 : 0;
      if (aHasRemaining !== bHasRemaining) return bHasRemaining - aHasRemaining;
      const aDue = a.neverAuditedCount + a.overdueCount;
      const bDue = b.neverAuditedCount + b.overdueCount;
      if (aDue !== bDue) return bDue - aDue;
      if (a.neverAuditedCount !== b.neverAuditedCount) {
        return b.neverAuditedCount - a.neverAuditedCount;
      }
      return a.roomName.localeCompare(b.roomName);
    });

    const totalEligible = eligibleAssets.length;
    const percent =
      totalEligible > 0
        ? Math.round((completedCount / totalEligible) * 100)
        : 0;

    return {
      quarter,
      year,
      daysLeft,
      totalEligible,
      completedCount,
      percent,
      rooms,
    };
  }, [
    eligibleAssets,
    lastAuditedMap,
    auditLocations,
    selectedRoomFilter,
    roomSearch,
  ]);

  const handleRequestAudit = async (e) => {
    e.preventDefault();
    if (!canRequestAudit || !requestAssetId) return;
    const target = requestableAssets.find((a) => a.asset_id === requestAssetId);
    if (!target) return;

    setRequestingAudit(true);
    setRequestFeedback(null);
    try {
      const { error } = await supabase.rpc("request_asset_audit", {
        p_asset_id: target.asset_id,
      });

      if (error) throw error;

      setAsset((prev) =>
        prev?.asset_id === target.asset_id
          ? {
              ...prev,
              status: "Audit Requested",
              audit_requested_by: userId || null,
              audit_requested_at: new Date().toISOString(),
            }
          : prev,
      );

      setRequestFeedback({
        type: "success",
        message: `Requested audit for ${target.asset_name}.`,
      });
      setRequestAssetId("");
      await refreshPendingAudits();
      if (onAuditsChanged) onAuditsChanged();
    } catch (err) {
      setRequestFeedback({
        type: "error",
        message:
          err?.message ||
          "Could not submit audit request. Check database permissions.",
      });
    } finally {
      setRequestingAudit(false);
    }
  };

  const toggleRoomExpanded = (roomKey) => {
    setExpandedRooms((prev) => ({
      ...prev,
      [roomKey]: !prev[roomKey],
    }));
  };

  const handleRequestAuditForSelectedAsset = async () => {
    if (
      !canRequestAudit ||
      !asset ||
      asset.status === "Audit Requested" ||
      EXCLUDED_AUDIT_STATUSES.includes(asset.status)
    ) {
      return;
    }

    setRequestingSelectedAudit(true);
    setSelectedAssetRequestFeedback(null);
    try {
      const { error } = await supabase.rpc("request_asset_audit", {
        p_asset_id: asset.asset_id,
      });

      if (error) throw error;

      setAsset((prev) =>
        prev
          ? {
              ...prev,
              status: "Audit Requested",
              audit_requested_by: userId || null,
              audit_requested_at: new Date().toISOString(),
            }
          : prev,
      );
      setSelectedAssetRequestFeedback({
        type: "success",
        message: `Audit requested for ${asset.asset_name}. The Asset Teacher has been queued.`,
      });
      await refreshPendingAudits();
      if (onAuditsChanged) onAuditsChanged();
    } catch (err) {
      setSelectedAssetRequestFeedback({
        type: "error",
        message:
          err?.message ||
          "Could not submit audit request. Check database permissions.",
      });
    } finally {
      setRequestingSelectedAudit(false);
    }
  };

  const handleStartPendingAudit = useCallback(
    (pendingAsset) => {
      if (!isAssetTeacher) return;
      setLocationPath(
        buildLocationPath(pendingAsset.location_id, auditLocations),
      );
      setLastScannedCode(pendingAsset.qr_code_id || "");
      setAssetError(null);
      setSelectedAssetRequestFeedback(null);
      setAssetActionMode("inspect");
      setCameraOpen(false);
      setAsset(pendingAsset);
    },
    [isAssetTeacher, auditLocations],
  );

  const lookupAsset = useCallback(async (qrValue) => {
    const normalized = (qrValue || "").trim().toUpperCase();
    if (!normalized) return;
    setLastScannedCode(normalized);
    setAssetLoading(true);
    setAssetError(null);
    setSelectedAssetRequestFeedback(null);
    try {
      const { data: found, error } = await supabase
        .from("assets")
        .select(
          "asset_id, asset_name, registration_no, qr_code_id, category, status, csp_height, location_id, audit_requested_by, audit_requested_at",
        )
        .eq("qr_code_id", normalized)
        .single();
      if (error || !found) {
        setAssetError(
          `No asset found with QR ID "${normalized}". Check the ID or register the asset first.`,
        );
        return;
      }
      const { data: allLocs } = await supabase
        .from("locations")
        .select("location_id, location_name, parent_location_id");
      setLocationPath(buildLocationPath(found.location_id, allLocs || []));
      setAssetActionMode("inspect");
      setAsset(found);
      setCameraOpen(false);
    } catch (err) {
      setAssetError("Lookup error: " + err.message);
    } finally {
      setAssetLoading(false);
    }
  }, []);

  const handleFileUpload = async (file) => {
    if (!file) return;
    setUploadLoading(true);
    setUploadError(null);
    try {
      let el = document.getElementById("audit-qr-file-hidden");
      if (!el) {
        el = document.createElement("div");
        el.id = "audit-qr-file-hidden";
        el.className = "hidden";
        document.body.appendChild(el);
      }
      if (!fileScannerRef.current) {
        fileScannerRef.current = new Html5Qrcode("audit-qr-file-hidden");
      }
      const decoded = await fileScannerRef.current.scanFile(file, false);
      await lookupAsset(decoded.trim().toUpperCase());
    } catch {
      setUploadError(
        "No QR code detected in this image. Try a clearer photo or use Type ID.",
      );
    } finally {
      setUploadLoading(false);
    }
  };

  const handleReset = () => {
    setCameraOpen(false);
    setAsset(null);
    setAssetError(null);
    setLocationPath("");
    setUsageStatus("");
    setPhysicalCondition("");
    setRemarks("");
    setFollowUp("");
    setPhotoFile(null);
    setPhotoPreview(null);
    setSubmitError(null);
    setSubmitted(null);
    setManualInput("");
    setUploadError(null);
    setSelectedAssetRequestFeedback(null);
    setAssetActionMode("inspect");
    setInputTab("manual");
  };

  const handleSubmit = async () => {
    if (!isAssetTeacher) {
      setSubmitError(
        "Only the Asset Teacher can complete and submit an audit inspection.",
      );
      return;
    }
    if (!usageStatus || !physicalCondition) {
      setSubmitError("Please select both Usage Status and Physical Condition.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const now = new Date();
      const inspectionDate = now.toISOString().split("T")[0];
      const inspectionTime = now.toTimeString().slice(0, 5);
      let photoUrl = null;

      if (photoFile) {
        try {
          const ext = photoFile.name.split(".").pop();
          const path = `audit/${asset.asset_id}-${now.getTime()}.${ext}`;
          const { error: upErr } = await supabase.storage
            .from("asset-images")
            .upload(path, photoFile, { contentType: photoFile.type });
          if (!upErr) {
            const { data: urlData } = supabase.storage
              .from("asset-images")
              .getPublicUrl(path);
            photoUrl = urlData.publicUrl;
          }
        } catch (uploadErr) {
          console.debug("Audit photo upload skipped:", uploadErr);
        }
      }

      const { error: insErr } = await supabase.from("asset_inspection").insert([
        {
          asset_id: asset.asset_id,
          staff_id: user?.id || null,
          session_id: null,
          asset_condition: physicalCondition,
          usage_status: usageStatus,
          is_submerged: false,
          inspection_date: inspectionDate,
          inspection_time: inspectionTime,
          inspector_name: user?.full_name || "Unknown",
          remarks: remarks || null,
          follow_up_action: followUp || null,
          image_url: photoUrl,
          verified_at: now.toISOString(),
        },
      ]);
      if (insErr) throw insErr;

      const statusMap = {
        Good: "Active",
        "Needs Maintenance": "Under Maintenance",
        Damaged: "Broken",
        Missing: "Lost",
        "Recommended for Disposal": asset.status,
      };
      const newStatus = statusMap[physicalCondition] ?? asset.status;
      let keptStatus = null;

      if (isDisposalLockedStatus(asset.status)) {
        keptStatus = asset.status;
      } else if (newStatus !== asset.status) {
        const { data: updatedRows, error: updErr } = await supabase
          .from("assets")
          .update({ status: newStatus })
          .eq("asset_id", asset.asset_id)
          .or(
            'status.is.null,status.not.in.("Disposal Requested","Disposal Approved","Disposed")',
          )
          .select("asset_id");

        if (!updErr && (!updatedRows || updatedRows.length === 0)) {
          const { data: latestRow } = await supabase
            .from("assets")
            .select("status")
            .eq("asset_id", asset.asset_id)
            .maybeSingle();
          if (isDisposalLockedStatus(latestRow?.status)) {
            keptStatus = latestRow.status;
          }
        }
      }

      try {
        const recNote = [remarks.trim(), followUp.trim()]
          .filter(Boolean)
          .join(" · ");
        const logDetails =
          physicalCondition === "Recommended for Disposal"
            ? formatDisposalRecommendationLog(
                recNote || `Flagged during audit (Usage=${usageStatus})`,
                "Audit",
              )
            : `Audit: Condition=${physicalCondition}, Usage=${usageStatus}`;

        await supabase.from("log_history").insert([
          {
            asset_id: asset.asset_id,
            staff_id: user?.id || null,
            log_details: logDetails,
            log_timestamp: now.toISOString(),
          },
        ]);
      } catch (logErr) {
        console.debug("Audit log history skipped:", logErr);
      }

      await fetchRecentAudits(user?.id);
      await refreshPendingAudits();
      if (onAuditsChanged) onAuditsChanged();

      if (physicalCondition === "Recommended for Disposal") {
        const recNote = [remarks.trim(), followUp.trim()]
          .filter(Boolean)
          .join(" · ");
        void notifyDisposalEvent({
          event: "disposal_suggestion_received",
          assetId: asset.asset_id,
          note: recNote || `Flagged during audit (Usage=${usageStatus})`,
        });
      }

      setSubmitted({
        assetName: asset.asset_name,
        qrId: asset.qr_code_id,
        condition: physicalCondition,
        time: `${inspectionDate} ${inspectionTime}`,
        keptStatus,
      });
    } catch (err) {
      setSubmitError("Failed to save audit: " + err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const nowDisplay = new Date().toLocaleString("en-GB", {
    dateStyle: "short",
    timeStyle: "short",
  });

  if (submitted) {
    return (
      <div className="max-w-5xl mx-auto space-y-6 fade-in">
        <Card accentBar>
          <div className="p-6 sm:p-8 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center shrink-0">
                <CheckCircleIcon className="w-7 h-7 text-emerald-600" />
              </div>
              <div>
                <h2 className="text-xl font-bold text-slate-900">
                  Audit Submitted
                </h2>
                <p className="text-sm text-slate-500">
                  Recorded at {submitted.time}
                </p>
              </div>
            </div>
            <div className="flex gap-2.5">
              <Button onClick={handleReset}>
                <CameraIcon className="w-4 h-4" />
                <span>Scan Next</span>
              </Button>
              <Button
                variant="secondary"
                onClick={() => {
                  void fetchRecentAudits(user?.id);
                  setSubmitted(null);
                }}
              >
                <ClipboardDocumentListIcon className="w-4 h-4" />
                <span>Reaudit</span>
              </Button>
            </div>
          </div>
          <div className="p-6 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold text-slate-900">{submitted.assetName}</p>
              {submitted.qrId && (
                <p className="font-mono text-xs text-teal-700 mt-0.5">
                  {submitted.qrId}
                </p>
              )}
            </div>
            <Badge
              variant={
                CONDITION_BADGE_VARIANT[submitted.condition] || "neutral"
              }
            >
              {submitted.condition}
            </Badge>
            {submitted.keptStatus && (
              <p className="w-full text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                Existing status (<span className="font-bold">{submitted.keptStatus}</span>) was preserved.
              </p>
            )}
          </div>
        </Card>

        {recentAudits.length > 0 && (
          <Card>
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-800">
                Today&apos;s Audits
              </h3>
              <Badge variant="brand">{recentAudits.length}</Badge>
            </div>
            <div className="divide-y divide-slate-100">
              {recentAudits.map((a, i) => (
                <div
                  key={i}
                  className="px-6 py-3.5 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-800 truncate">
                      {a.assets?.asset_name || "—"}
                    </p>
                    {a.assets?.qr_code_id && (
                      <p className="text-xs font-mono text-teal-700">
                        {a.assets.qr_code_id}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <Badge
                      variant={
                        CONDITION_BADGE_VARIANT[a.asset_condition] || "neutral"
                      }
                    >
                      {a.asset_condition}
                    </Badge>
                    <span className="text-xs tabular-nums-ops text-slate-500">
                      {a.inspection_time}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 fade-in">
      <PageHeader
        title="Asset QR Audit"
        badge={<Badge variant="brand">Web Audit</Badge>}
        subtitle="Look up an asset by code, QR image, or camera, then log usage and physical condition."
        actions={
          recentAudits.length > 0 && !asset ? (
            <div className="shrink-0 flex items-center gap-2.5 bg-slate-50 px-4 py-2 rounded-md border border-slate-200">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Today
              </span>
              <span className="text-xl font-bold tabular-nums-ops text-teal-700">
                {recentAudits.length}
              </span>
            </div>
          ) : null
        }
      />

      {!asset ? (
        <div className="space-y-6">
          {/* QR / ASSET LOOKUP INPUT CARD */}
          <Card className="w-full p-6 space-y-5">
            <div className="flex gap-2 flex-wrap border-b border-slate-200 pb-3">
              {INPUT_TABS.map(({ key, Icon, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setInputTab(key);
                    setCameraOpen(key === "camera");
                    setAssetError(null);
                    setUploadError(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors ${
                    inputTab === key
                      ? "bg-teal-600 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {inputTab === "manual" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-3 items-end">
                  <div className="flex-1 w-full">
                    <Input
                      label="QR Code ID"
                      value={manualInput}
                      onChange={(e) =>
                        setManualInput(e.target.value.toUpperCase())
                      }
                      onKeyDown={(e) =>
                        e.key === "Enter" && void lookupAsset(manualInput)
                      }
                      placeholder="e.g. YBA1346-00001"
                      className="font-mono uppercase tracking-widest"
                    />
                  </div>
                  <Button
                    onClick={() => void lookupAsset(manualInput)}
                    disabled={!manualInput.trim() || assetLoading}
                  >
                    {assetLoading ? "Searching…" : "Find Asset"}
                  </Button>
                </div>
                <p className="text-xs text-slate-400">
                  Expected tag format:{" "}
                  <span className="font-mono">SCHOOLCODE-00000</span>
                </p>

                {roomOptions.length > 0 && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <label
                      htmlFor="audit-lookup-room-filter"
                      className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                    >
                      Quick Pick by Room
                    </label>
                    <select
                      id="audit-lookup-room-filter"
                      value={lookupRoomId}
                      onChange={(e) => setLookupRoomId(e.target.value)}
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none"
                    >
                      <option value="">
                        Select a room to browse its assets...
                      </option>
                      {roomOptions.map((room) => (
                        <option key={room.key} value={room.key}>
                          {room.name}
                        </option>
                      ))}
                    </select>

                    {lookupRoomId && (
                      <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto pt-1">
                        {lookupRoomAssets.map((item) => (
                          <button
                            key={item.asset_id}
                            type="button"
                            onClick={() => {
                              if (item.qr_code_id) {
                                setManualInput(item.qr_code_id);
                                void lookupAsset(item.qr_code_id);
                              } else {
                                setLocationPath(
                                  buildLocationPath(
                                    item.location_id,
                                    auditLocations,
                                  ),
                                );
                                setLastScannedCode("");
                                setAssetError(null);
                                setSelectedAssetRequestFeedback(null);
                                setAssetActionMode("inspect");
                                setCameraOpen(false);
                                setAsset(item);
                              }
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-slate-200 bg-white hover:bg-teal-50 hover:border-teal-300 text-xs text-slate-700 transition-colors cursor-pointer"
                          >
                            <span className="font-medium truncate max-w-[160px]">
                              {item.asset_name}
                            </span>
                            {item.qr_code_id && (
                              <span className="font-mono text-[11px] text-teal-700">
                                {item.qr_code_id}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {inputTab === "upload" && (
              <div className="space-y-3">
                <label className="block cursor-pointer">
                  <div className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-8 text-center transition-colors bg-slate-50/50">
                    <PhotoIcon className="w-8 h-8 text-slate-500 mx-auto mb-2" />
                    <p className="text-sm font-bold text-slate-800">
                      {uploadLoading
                        ? "Scanning image for QR…"
                        : "Choose a QR screenshot or photo"}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">
                      PNG, JPG, WebP
                    </p>
                  </div>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) =>
                      e.target.files?.[0] &&
                      void handleFileUpload(e.target.files[0])
                    }
                  />
                </label>
                {uploadError && (
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
                    <ExclamationTriangleIcon className="w-4 h-4 shrink-0" />
                    <span>{uploadError}</span>
                  </div>
                )}
              </div>
            )}

            {inputTab === "camera" && (
              <div className="space-y-3">
                {cameraOpen ? (
                  <QrScannerBox
                    onDecoded={(decoded) => void lookupAsset(decoded)}
                    onClose={() => setCameraOpen(false)}
                    lastScannedCode={lastScannedCode}
                  />
                ) : (
                  <div className="p-6 border border-slate-200 rounded-xl bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <p className="text-sm font-bold text-slate-800">
                        Rear / Web Camera Ready
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        Opens the shared `html5-qrcode` reader inside a bounded
                        frame.
                      </p>
                    </div>
                    <Button onClick={() => setCameraOpen(true)}>
                      <CameraIcon className="w-4 h-4" />
                      <span>Start Camera</span>
                    </Button>
                  </div>
                )}
              </div>
            )}

            {assetError && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5 text-sm text-red-700">
                  <ExclamationTriangleIcon className="w-5 h-5 shrink-0 mt-0.5" />
                  <span>{assetError}</span>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => setInputTab("manual")}
                >
                  Edit ID
                </Button>
              </div>
            )}
          </Card>

          {/* PENDING AUDIT REQUESTS QUEUE */}
          <Card className="overflow-hidden border-slate-200 border-t-4 border-t-teal-600">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2 className="text-base md:text-lg font-bold text-slate-800">
                  {auditQueueHeading}
                </h2>
                {headerPendingCount > 0 && (
                  <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-teal-600 text-white">
                    {headerPendingCount}
                  </span>
                )}
              </div>

              {canViewAllRequests && (
                <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setRequestScopeOverride("mine")}
                    className={`px-3 py-1 rounded-md text-xs font-bold tabular-nums-ops whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                      requestScope === "mine"
                        ? "bg-teal-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    My Requests ({myPendingAuditAssets.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setRequestScopeOverride("all")}
                    className={`px-3 py-1 rounded-md text-xs font-bold tabular-nums-ops whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                      requestScope === "all"
                        ? "bg-teal-600 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-200/70"
                    }`}
                  >
                    All Requests ({filteredPendingAuditAssets.length})
                  </button>
                </div>
              )}
            </div>

            {/* Room/Location Filter & Search Controls */}
            <div className="w-full px-6 py-3 bg-slate-50/70 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2.5">
              <select
                value={selectedRoomFilter}
                onChange={(e) => setSelectedRoomFilter(e.target.value)}
                aria-label="Filter by room or location"
                className="w-full sm:w-56 min-w-0 truncate h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none"
              >
                <option value="all">All Rooms / Locations</option>
                {roomOptions.map((room) => (
                  <option key={room.key} value={room.key}>
                    {room.name}
                  </option>
                ))}
              </select>

              <div className="relative flex-1 min-w-0">
                <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={roomSearch}
                  onChange={(e) => setRoomSearch(e.target.value)}
                  placeholder="Search room, asset name, or QR ID..."
                  aria-label="Search room, asset name, or QR ID"
                  className="w-full h-10 pl-9 pr-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none"
                />
              </div>

              {(selectedRoomFilter !== "all" || roomSearch.trim()) && (
                <button
                  type="button"
                  onClick={() => {
                    setSelectedRoomFilter("all");
                    setRoomSearch("");
                  }}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 shrink-0 self-start sm:self-auto cursor-pointer"
                >
                  Clear filters
                </button>
              )}
            </div>

            {/* Compact Request for Audit Picker (all 3 school roles) */}
            {canRequestAudit && (
              <form
                onSubmit={handleRequestAudit}
                className="w-full px-6 py-3 bg-teal-50/40 border-b border-teal-100 space-y-2"
              >
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full">
                  <select
                    value={requestAssetId}
                    onChange={(e) => setRequestAssetId(e.target.value)}
                    aria-label="Select asset to request audit"
                    className="flex-1 min-w-0 truncate h-10 px-3 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none"
                  >
                    <option value="">
                      {requestableAssets.length === 0
                        ? "No eligible assets match the current filter"
                        : `Select asset to request audit (${requestableAssets.length})...`}
                    </option>
                    {requestableAssets.map((item) => {
                      const roomName = getShortLocationName(
                        item.location_id,
                        auditLocations,
                      );
                      return (
                        <option key={item.asset_id} value={item.asset_id}>
                          {item.asset_name} ({item.qr_code_id || item.asset_id})
                          {" — "}
                          {roomName}
                        </option>
                      );
                    })}
                  </select>

                  <button
                    type="submit"
                    disabled={!requestAssetId || requestingAudit}
                    className="h-10 px-4 rounded-lg text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 bg-teal-600 text-white hover:bg-teal-700 cursor-pointer disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    <PaperAirplaneIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {requestingAudit ? "Submitting…" : "Request for Audit"}
                    </span>
                  </button>
                </div>

                {requestFeedback && (
                  <p
                    className={`text-xs font-semibold ${
                      requestFeedback.type === "error"
                        ? "text-red-600"
                        : "text-emerald-700"
                    }`}
                  >
                    {requestFeedback.message}
                  </p>
                )}
              </form>
            )}

            {pendingLoading && allAssets.length === 0 ? (
              <div className="py-8 px-6 text-center text-sm font-medium text-slate-500">
                Loading pending audit requests...
              </div>
            ) : displayedPendingAuditAssets.length === 0 ? (
              <div className="py-8 px-6 text-center bg-slate-50/70 space-y-2">
                <CheckCircleIcon className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-sm font-bold text-slate-700">
                  {requestScope === "mine"
                    ? "You have no pending audit requests"
                    : pendingAuditAssets.length === 0
                      ? "No pending audit requests"
                      : "No pending requests match your filter"}
                </p>
                <p className="text-xs text-slate-500">
                  {requestScope === "mine"
                    ? canViewAllRequests &&
                      filteredPendingAuditAssets.length > 0
                      ? `${filteredPendingAuditAssets.length} pending ${filteredPendingAuditAssets.length === 1 ? "request is" : "requests are"} submitted by other staff.`
                      : !canViewAllRequests && myTotalPendingCount > 0
                        ? "Try clearing the room or search filter to view your pending requests."
                        : "Assets you flag for audit will appear here."
                    : pendingAuditAssets.length === 0
                      ? isAssetTeacher
                        ? "Assets marked as Audit Requested will appear here for quick verification."
                        : "Assets marked as Audit Requested will appear here."
                      : "Try clearing the room or search filter to view all pending requests."}
                </p>
                {canViewAllRequests &&
                  requestScope === "mine" &&
                  filteredPendingAuditAssets.length > 0 && (
                    <div className="pt-1">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => setRequestScopeOverride("all")}
                      >
                        View All Requests ({filteredPendingAuditAssets.length})
                      </Button>
                    </div>
                  )}
                {import.meta.env.DEV &&
                  canViewAllRequests &&
                  requestScope === "mine" &&
                  nullRequesterPendingCount > 0 && (
                    <p className="text-[11px] text-slate-400 font-mono">
                      Dev hint: {nullRequesterPendingCount} pending{" "}
                      {nullRequesterPendingCount === 1
                        ? "row has"
                        : "rows have"}{" "}
                      audit_requested_by = null (check request_asset_audit RPC
                      or legacy rows).
                    </p>
                  )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-fixed w-full min-w-[680px] divide-y divide-slate-200 text-sm">
                  <colgroup>
                    <col className="w-[32%]" />
                    <col className="w-[24%]" />
                    <col className="w-[20%]" />
                    <col className="w-[24%]" />
                  </colgroup>
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Asset
                      </th>
                      <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Location
                      </th>
                      <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                        Last Audited
                      </th>
                      <th className="px-6 py-3 text-right align-top text-xs font-bold text-slate-500 uppercase">
                        {isAssetTeacher ? "Actions" : "Status"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {displayedPendingAuditAssets.map((item) => {
                      const lastVerified = lastAuditedMap[item.asset_id];
                      const requestedDate = formatShortDate(
                        item.audit_requested_at,
                      );
                      const requesterId = normalizeUuid(
                        item.audit_requested_by,
                      );
                      const isMine =
                        Boolean(requesterId) && currentUserIds.has(requesterId);
                      return (
                        <tr key={item.asset_id} className="hover:bg-slate-50">
                          <td
                            className="px-6 py-3.5 align-top"
                            style={CELL_UNLOCK}
                          >
                            <div className="font-bold text-slate-900 text-sm">
                              {item.asset_name}
                            </div>
                            <div className="font-mono text-xs text-slate-500">
                              {item.qr_code_id || item.asset_id}
                            </div>
                            {item.audit_requested_by ? (
                              <div
                                className={`text-[11px] font-medium mt-1 tabular-nums-ops ${
                                  isMine ? "text-teal-800" : "text-slate-500"
                                }`}
                              >
                                {isMine
                                  ? "Requested by you"
                                  : "Requested by another staff"}
                                {requestedDate ? ` · ${requestedDate}` : ""}
                              </div>
                            ) : import.meta.env.DEV ? (
                              <div className="text-[11px] font-medium mt-1 text-slate-400 italic">
                                Requester not recorded (audit_requested_by is
                                null)
                              </div>
                            ) : null}
                          </td>
                          <td
                            className="px-6 py-3.5 align-top text-slate-700"
                            style={CELL_UNLOCK}
                          >
                            <span
                              title={buildLocationPath(
                                item.location_id,
                                auditLocations,
                              )}
                            >
                              {getShortLocationName(
                                item.location_id,
                                auditLocations,
                              )}
                            </span>
                          </td>
                          <td
                            className="px-6 py-3.5 align-top whitespace-nowrap"
                            style={CELL_UNLOCK}
                          >
                            {lastVerified ? (
                              <span className="text-xs text-slate-600 tabular-nums-ops whitespace-nowrap">
                                {formatShortDate(lastVerified)}
                              </span>
                            ) : (
                              <span className="text-xs text-slate-500 italic">
                                Never audited
                              </span>
                            )}
                          </td>
                          <td
                            className="px-6 py-3.5 align-top text-right whitespace-nowrap"
                            style={CELL_UNLOCK}
                          >
                            {isAssetTeacher ? (
                              <Button
                                size="sm"
                                onClick={() => handleStartPendingAudit(item)}
                              >
                                Audit Now
                              </Button>
                            ) : (
                              <Badge variant="neutral">
                                Awaiting Asset Teacher
                              </Badge>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {/* 30-DAY REQUEST OUTCOMES / HISTORY */}
            <div className="border-t border-slate-200 px-6 py-3 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  {outcomesHeading}
                </h3>
                <span className="px-2 py-0.5 text-[11px] font-bold tabular-nums-ops rounded-full bg-slate-200 text-slate-700">
                  {displayedRequestOutcomes.length}
                </span>
              </div>

              {isAssetTeacher && (
                <button
                  type="button"
                  onClick={() => setOutcomesOpenOverride(!showOutcomesBody)}
                  className="text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                >
                  {showOutcomesBody ? "Hide" : "Show"}
                </button>
              )}
            </div>

            {showOutcomesBody &&
              (displayedRequestOutcomes.length === 0 ? (
                <div className="py-5 px-6 text-center text-xs text-slate-500 bg-white">
                  No completed audit requests in the last 30 days.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table-fixed w-full min-w-[680px] divide-y divide-slate-200 text-sm">
                    <colgroup>
                      <col className="w-[32%]" />
                      <col className="w-[24%]" />
                      <col className="w-[24%]" />
                      <col className="w-[20%]" />
                    </colgroup>
                    <thead className="bg-slate-50">
                      <tr>
                        <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                          Asset
                        </th>
                        <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                          Location
                        </th>
                        <th className="px-6 py-3 text-left align-top text-xs font-bold text-slate-500 uppercase">
                          Outcome
                        </th>
                        <th className="px-6 py-3 text-right align-top text-xs font-bold text-slate-500 uppercase">
                          Audited Date
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 bg-white">
                      {displayedRequestOutcomes.map((item) => {
                        const outcome = getOutcomeStatusDisplay(item.status);
                        const lastCondition = lastConditionMap[item.asset_id];
                        const auditedDate = formatShortDate(
                          lastAuditedMap[item.asset_id],
                        );
                        const requestedDate = formatShortDate(
                          item.audit_requested_at,
                        );
                        const requesterId = normalizeUuid(
                          item.audit_requested_by,
                        );
                        const isMine =
                          Boolean(requesterId) &&
                          currentUserIds.has(requesterId);

                        return (
                          <tr key={item.asset_id} className="hover:bg-slate-50">
                            <td
                              className="px-6 py-3.5 align-top"
                              style={CELL_UNLOCK}
                            >
                              <div className="font-bold text-slate-900 text-sm">
                                {item.asset_name}
                              </div>
                              <div className="font-mono text-xs text-slate-500">
                                {item.qr_code_id || item.asset_id}
                              </div>
                              <div
                                className={`text-[11px] font-medium mt-1 tabular-nums-ops ${
                                  isMine ? "text-teal-800" : "text-slate-500"
                                }`}
                              >
                                {isMine
                                  ? "Requested by you"
                                  : "Requested by another staff"}
                                {requestedDate ? ` · ${requestedDate}` : ""}
                              </div>
                            </td>
                            <td
                              className="px-6 py-3.5 align-top text-slate-700"
                              style={CELL_UNLOCK}
                            >
                              <span
                                title={buildLocationPath(
                                  item.location_id,
                                  auditLocations,
                                )}
                              >
                                {getShortLocationName(
                                  item.location_id,
                                  auditLocations,
                                )}
                              </span>
                            </td>
                            <td
                              className="px-6 py-3.5 align-top"
                              style={CELL_UNLOCK}
                            >
                              <Badge variant={outcome.variant}>
                                {outcome.label}
                              </Badge>
                              {lastCondition && (
                                <div className="text-[11px] text-slate-500 mt-1">
                                  Condition: {lastCondition}
                                </div>
                              )}
                            </td>
                            <td
                              className="px-6 py-3.5 align-top text-right whitespace-nowrap"
                              style={CELL_UNLOCK}
                            >
                              {auditedDate ? (
                                <span className="text-xs text-slate-600 tabular-nums-ops whitespace-nowrap">
                                  {auditedDate}
                                </span>
                              ) : (
                                <span className="text-xs text-slate-400">
                                  —
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
          </Card>

          {/* QUARTERLY FULL-COVERAGE ROOM-BY-ROOM AUDIT PLAN */}
          {isAssetTeacher && (
            <Card className="overflow-hidden border-teal-200 border-t-4 border-t-teal-600">
            <div className="px-6 py-4 bg-teal-50/40 border-b border-teal-100 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <CalendarDaysIcon className="w-5 h-5 text-teal-700 shrink-0" />
                  <h2 className="text-base md:text-lg font-bold text-slate-800">
                    Quarterly Audit Plan
                  </h2>
                </div>
                <span className="text-xs font-bold tabular-nums-ops text-teal-800">
                  {quarterlyPlan.percent}% complete
                </span>
              </div>

              <p className="text-sm font-semibold text-slate-700 tabular-nums-ops">
                Q{quarterlyPlan.quarter} {quarterlyPlan.year} Audit:{" "}
                <span className="text-teal-800 font-bold">
                  {quarterlyPlan.completedCount} / {quarterlyPlan.totalEligible}
                </span>{" "}
                assets completed •{" "}
                <span className="text-slate-900 font-bold">
                  {quarterlyPlan.daysLeft}
                </span>{" "}
                {quarterlyPlan.daysLeft === 1 ? "day" : "days"} left in Q
                {quarterlyPlan.quarter}
              </p>

              <div className="w-full h-2.5 bg-slate-200/80 rounded-full overflow-hidden">
                <div
                  className="h-full bg-teal-600 rounded-full transition-all duration-300"
                  style={{ width: `${quarterlyPlan.percent}%` }}
                />
              </div>
            </div>

            {quarterlyPlan.rooms.length === 0 ? (
              <div className="py-8 px-6 text-center text-sm text-slate-500">
                {eligibleAssets.length === 0
                  ? "No eligible school assets found for this quarter."
                  : "No rooms match your current room or search filter."}
              </div>
            ) : (
              <div className="divide-y divide-slate-200">
                {quarterlyPlan.rooms.map((room) => {
                  const isExpanded = Boolean(expandedRooms[room.key]);
                  const roomPct =
                    room.total > 0
                      ? Math.round((room.done / room.total) * 100)
                      : 0;
                  const isComplete = room.remaining === 0;

                  return (
                    <div key={room.key} className="bg-white">
                      <button
                        type="button"
                        onClick={() => toggleRoomExpanded(room.key)}
                        className="w-full px-6 py-3.5 flex flex-col gap-2 text-left hover:bg-slate-50 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-teal-600"
                        aria-expanded={isExpanded}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <div className="flex items-center gap-2 min-w-0">
                            {isExpanded ? (
                              <ChevronDownIcon className="w-4 h-4 text-slate-500 shrink-0" />
                            ) : (
                              <ChevronRightIcon className="w-4 h-4 text-slate-500 shrink-0" />
                            )}
                            <span
                              className="font-bold text-sm text-slate-900 truncate"
                              title={room.fullPath}
                            >
                              {room.roomName} —{" "}
                              {isComplete
                                ? "Completed"
                                : `${room.remaining} remaining this quarter`}
                            </span>
                            {room.requestedCount > 0 && (
                              <span className="px-2 py-0.5 text-[11px] font-bold tabular-nums-ops rounded-full bg-amber-100 text-amber-900 border border-amber-200 shrink-0">
                                {room.requestedCount} requested
                              </span>
                            )}
                          </div>

                          <span className="text-xs font-semibold text-slate-600 tabular-nums-ops whitespace-nowrap shrink-0 ml-auto">
                            {room.done} of {room.total}
                          </span>
                        </div>

                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all duration-300 ${
                              isComplete
                                ? "bg-emerald-500"
                                : room.requestedCount > 0
                                  ? "bg-amber-500"
                                  : "bg-teal-600"
                            }`}
                            style={{ width: `${roomPct}%` }}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="border-t border-slate-100 bg-slate-50/60 px-6 py-3">
                          {isComplete ? (
                            <p className="text-xs font-medium text-emerald-700 flex items-center gap-1.5 py-1">
                              <CheckCircleIcon className="w-4 h-4 shrink-0" />
                              All eligible assets in this room have been audited
                              this quarter.
                            </p>
                          ) : (
                            <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200 bg-white overflow-hidden">
                              {room.remainingAssets.map((item) => (
                                <div
                                  key={item.asset_id}
                                  className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                                >
                                  <div className="min-w-0">
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-bold text-slate-900">
                                        {item.asset_name}
                                      </span>
                                      {item.status === "Audit Requested" && (
                                        <Badge variant="warning">
                                          Audit Requested
                                        </Badge>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mt-0.5">
                                      <span className="font-mono">
                                        {item.qr_code_id || item.asset_id}
                                      </span>
                                      <span aria-hidden="true">·</span>
                                      <span className="tabular-nums-ops">
                                        {item.lastVerified
                                          ? `Last audited ${formatShortDate(item.lastVerified)}`
                                          : "Never audited"}
                                      </span>
                                    </div>
                                  </div>

                                  {isAssetTeacher ? (
                                    <Button
                                      size="sm"
                                      onClick={() =>
                                        handleStartPendingAudit(item)
                                      }
                                      className="shrink-0"
                                    >
                                      Audit Now
                                    </Button>
                                  ) : (
                                    <Badge variant="neutral">
                                      Awaiting Asset Teacher
                                    </Badge>
                                  )}
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
            </Card>
          )}

          {/* TODAY'S AUDITS */}
          {isAssetTeacher && (
            <Card className="w-full overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-slate-800">
                  Today&apos;s Audits
                </h2>
                <Badge variant="brand">{recentAudits.length} logged</Badge>
              </div>
              {recentAudits.length === 0 ? (
                <div className="p-6 text-sm text-slate-500">
                  No audits recorded yet today. Look up an asset above to start.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {recentAudits.map((a, i) => (
                    <div
                      key={i}
                      className="px-6 py-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-800 truncate">
                          {a.assets?.asset_name || "—"}
                        </p>
                        {a.assets?.qr_code_id && (
                          <p className="text-xs font-mono text-teal-700">
                            {a.assets.qr_code_id}
                          </p>
                        )}
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <Badge
                          variant={
                            CONDITION_BADGE_VARIANT[a.asset_condition] ||
                            "neutral"
                          }
                        >
                          {a.asset_condition}
                        </Badge>
                        <p className="text-xs tabular-nums-ops text-slate-500">
                          {a.inspection_time}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {isAssetTeacher && (
            <div className="flex justify-center">
              <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setAssetActionMode("inspect")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    assetActionMode === "inspect"
                      ? "bg-teal-600 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  Perform Audit
                </button>
                <button
                  type="button"
                  onClick={() => setAssetActionMode("request")}
                  className={`px-3.5 py-1.5 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                    assetActionMode === "request"
                      ? "bg-teal-600 text-white shadow-xs"
                      : "text-slate-600 hover:bg-slate-200/70"
                  }`}
                >
                  Request Audit
                </button>
              </div>
            </div>
          )}

          {!isAssetTeacher || assetActionMode === "request" ? (
            <div className="max-w-xl mx-auto">
          <Card accentBar>
            <div className="p-6 space-y-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                    Selected Asset
                  </p>
                  <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                    {asset.asset_name}
                  </h2>
                  {asset.qr_code_id && (
                    <p className="font-mono text-sm text-slate-600 mt-0.5">
                      {asset.qr_code_id}
                    </p>
                  )}
                </div>
                <Badge
                  variant={
                    asset.status === "Active"
                      ? "active"
                      : asset.status === "Audit Requested" ||
                          asset.status === "Lost"
                        ? "warning"
                        : EXCLUDED_AUDIT_STATUSES.includes(asset.status)
                          ? "danger"
                          : "neutral"
                  }
                >
                  {asset.status}
                </Badge>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <dt className="font-bold uppercase tracking-wider text-slate-600">
                    Category
                  </dt>
                  <dd className="text-slate-800 font-semibold mt-1">
                    {asset.category || "—"}
                  </dd>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                  <dt className="font-bold uppercase tracking-wider text-slate-600">
                    CSP Height
                  </dt>
                  <dd className="text-slate-800 font-semibold tabular-nums-ops mt-1">
                    {asset.csp_height ? `${asset.csp_height} cm` : "—"}
                  </dd>
                </div>
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 col-span-2">
                  <dt className="font-bold uppercase tracking-wider text-slate-600">
                    Location
                  </dt>
                  <dd className="text-slate-800 font-semibold mt-1">
                    {locationPath}
                  </dd>
                </div>
              </dl>

              {asset.status === "Audit Requested" &&
                selectedAssetRequestFeedback?.type !== "success" && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs font-semibold text-amber-900">
                  This asset is already queued as Audit Requested and awaiting
                  verification by the Asset Teacher.
                </div>
              )}

              {EXCLUDED_AUDIT_STATUSES.includes(asset.status) && (
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700">
                  Audit requests are unavailable for assets marked as{" "}
                  {asset.status}.
                </div>
              )}

              {selectedAssetRequestFeedback && (
                <div
                  className={`p-3 rounded-xl border text-xs font-semibold ${
                    selectedAssetRequestFeedback.type === "error"
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-emerald-50 border-emerald-200 text-emerald-800"
                  }`}
                >
                  {selectedAssetRequestFeedback.message}
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-3 pt-1">
                <Button
                  className="flex-1"
                  disabled={
                    requestingSelectedAudit ||
                    asset.status === "Audit Requested" ||
                    EXCLUDED_AUDIT_STATUSES.includes(asset.status)
                  }
                  onClick={() => void handleRequestAuditForSelectedAsset()}
                >
                  <PaperAirplaneIcon className="w-4 h-4" />
                  <span>
                    {requestingSelectedAudit
                      ? "Submitting…"
                      : asset.status === "Audit Requested"
                        ? "Already Requested"
                        : "Request Audit for This Asset"}
                  </span>
                </Button>

                <Button
                  variant="secondary"
                  onClick={handleReset}
                  className="shrink-0"
                >
                  <XMarkIcon className="w-4 h-4" />
                  <span>Scan Different Asset</span>
                </Button>
              </div>
            </div>
          </Card>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-5 lg:sticky lg:top-6 space-y-4">
            <Card accentBar>
              <div className="p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
                      Selected Asset
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      {asset.asset_name}
                    </h2>
                    {asset.qr_code_id && (
                      <p className="font-mono text-sm text-slate-600 mt-0.5">
                        {asset.qr_code_id}
                      </p>
                    )}
                  </div>
                  <Badge
                    variant={
                      asset.status === "Active"
                        ? "active"
                        : asset.status === "Audit Requested" ||
                            asset.status === "Lost"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {asset.status}
                  </Badge>
                </div>

                <dl className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">
                      Category
                    </dt>
                    <dd className="text-slate-800 font-semibold mt-1">
                      {asset.category || "—"}
                    </dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">
                      CSP Height
                    </dt>
                    <dd className="text-slate-800 font-semibold tabular-nums-ops mt-1">
                      {asset.csp_height ? `${asset.csp_height} cm` : "—"}
                    </dd>
                  </div>
                  <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 col-span-2">
                    <dt className="font-bold uppercase tracking-wider text-slate-600">
                      Location
                    </dt>
                    <dd className="text-slate-800 font-semibold mt-1">
                      {locationPath}
                    </dd>
                  </div>
                </dl>

                <Button
                  variant="secondary"
                  className="w-full"
                  onClick={handleReset}
                >
                  <XMarkIcon className="w-4 h-4" />
                  <span>Scan Different Asset</span>
                </Button>
              </div>
            </Card>
          </div>

          <div className="lg:col-span-7">
            <Card className="p-6 space-y-5">
              <div className="border-b border-slate-100 pb-4">
                <h2 className="text-lg font-bold text-slate-900">
                  Audit Inspection Form
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Inspector: {user?.full_name || "Unknown"} · {nowDisplay}
                </p>
              </div>

              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                  Usage Status <span className="text-red-500">*</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {USAGE_OPTIONS.map((opt) => (
                    <label
                      key={opt.value}
                      className={`flex items-center gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                        usageStatus === opt.value
                          ? "border-teal-600 bg-teal-50/70"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="radio"
                        name="usage"
                        value={opt.value}
                        checked={usageStatus === opt.value}
                        onChange={() => setUsageStatus(opt.value)}
                        className="accent-teal-600 w-4 h-4 shrink-0"
                      />
                      <span
                        className={`w-2.5 h-2.5 rounded-full shrink-0 ${opt.dot}`}
                      />
                      <div>
                        <p className="text-sm font-bold text-slate-800">
                          {opt.label}
                        </p>
                        <p className="text-xs text-slate-500">{opt.desc}</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>

              <Select
                label="Physical Condition *"
                value={physicalCondition}
                onChange={(e) => setPhysicalCondition(e.target.value)}
                options={[
                  { value: "", label: "Select condition..." },
                  ...CONDITIONS.map((c) => ({
                    value: c.value,
                    label: c.label,
                  })),
                ]}
              />

              {physicalCondition === "Recommended for Disposal" && (
                <p className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-xs text-amber-900">
                  Add unfixable or disposal details in Remarks / Follow-up Action — saved read-only for Headmaster disposal review without changing asset status.
                </p>
              )}

              <Textarea
                label="Remarks"
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Any observations or notes…"
              />

              <div>
                <label className="text-xs font-bold text-slate-600 uppercase tracking-wider block mb-1.5">
                  Photo Evidence
                </label>
                <label className="block cursor-pointer">
                  <div className="border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-4 text-center transition-colors bg-slate-50/50">
                    {photoPreview ? (
                      <div className="flex items-center gap-3 text-left">
                        <img
                          src={photoPreview}
                          alt="Preview"
                          className="w-14 h-14 object-cover rounded-lg border border-slate-200 shrink-0"
                        />
                        <div>
                          <p className="text-xs font-bold text-teal-700">
                            Photo attached
                          </p>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.preventDefault();
                              setPhotoFile(null);
                              setPhotoPreview(null);
                            }}
                            className="text-xs text-red-600 hover:underline mt-0.5"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600">
                        <CameraIcon className="w-4 h-4 shrink-0" />
                        <span>Upload or Capture Photo</span>
                      </span>
                    )}
                  </div>
                  {!photoPreview && (
                    <input
                      type="file"
                      accept="image/*"
                      capture="environment"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        setPhotoFile(f);
                        const reader = new FileReader();
                        reader.onload = (ev) =>
                          setPhotoPreview(ev.target.result);
                        reader.readAsDataURL(f);
                      }}
                    />
                  )}
                </label>
              </div>

              <Input
                label="Follow-up Action"
                value={followUp}
                onChange={(e) => setFollowUp(e.target.value)}
                placeholder="e.g. Schedule maintenance, report to office…"
              />

              {submitError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
                  {submitError}
                </div>
              )}

              <Button
                className="w-full py-3.5"
                disabled={submitting || !usageStatus || !physicalCondition}
                onClick={() => void handleSubmit()}
              >
                <CheckCircleIcon className="w-4 h-4" />
                <span>
                  {submitting ? "Submitting…" : "Submit Audit Record"}
                </span>
              </Button>
            </Card>
          </div>
        </div>
          )}
        </div>
      )}
    </div>
  );
}
