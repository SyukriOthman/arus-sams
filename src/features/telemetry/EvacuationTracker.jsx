import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../../supabaseClient";
import Card from "../../components/ui/Card";
import Badge from "../../components/ui/Badge";
import Button from "../../components/ui/Button";
import PageHeader from "../../components/ui/PageHeader";
import { exportEvacuationPdf } from "../../utils/exportEvacuationPdf";
import {
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  FunnelIcon,
  HandRaisedIcon,
  MapPinIcon,
  ShieldCheckIcon,
  WifiIcon,
} from "@heroicons/react/24/outline";

const COMMAND_ROLES = ["headmaster", "asset_teacher", "superadmin"];
const EVACUATION_TABLE_COLS = [
  "w-[7%]",
  "w-[20%]",
  "w-[11%]",
  "w-[15%]",
  "w-[15%]",
  "w-[14%]",
  "w-[18%]",
];

function getCacheKey(schoolId) {
  return `arus_sams_evacuation_cache_${schoolId}`;
}

function getOutboxKey(schoolId) {
  return `arus_sams_evacuation_outbox_${schoolId}`;
}

function readSnapshot(schoolId) {
  if (!schoolId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getCacheKey(schoolId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.orders)) return null;
    const hasDraftOrders = parsed.orders.some((o) => o?.is_offline_draft);
    return {
      orders: parsed.orders,
      locationMap: parsed.locationMap || {},
      protectInPlaceAssets: Array.isArray(parsed.protectInPlaceAssets)
        ? parsed.protectInPlaceAssets
        : [],
      schoolName:
        typeof parsed.schoolName === "string" ? parsed.schoolName : "",
      cachedAt: parsed.cachedAt || null,
      isOfflineDraft: Boolean(parsed.isOfflineDraft) || hasDraftOrders,
    };
  } catch {
    return null;
  }
}

function writeSnapshot(
  schoolId,
  orders,
  locationMap,
  isOfflineDraft = false,
  protectInPlaceAssets = [],
  schoolName = "",
) {
  if (!schoolId || typeof window === "undefined") return null;
  try {
    const cachedAt = new Date().toISOString();
    const draftFlag =
      Boolean(isOfflineDraft) ||
      (Array.isArray(orders) && orders.some((o) => o?.is_offline_draft));
    window.localStorage.setItem(
      getCacheKey(schoolId),
      JSON.stringify({
        orders,
        locationMap,
        protectInPlaceAssets,
        schoolName,
        cachedAt,
        isOfflineDraft: draftFlag,
      }),
    );
    return cachedAt;
  } catch {
    return null;
  }
}

function readOutbox(schoolId) {
  if (!schoolId || typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(getOutboxKey(schoolId));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOutbox(schoolId, queue) {
  if (!schoolId || typeof window === "undefined") return;
  try {
    window.localStorage.setItem(getOutboxKey(schoolId), JSON.stringify(queue));
  } catch {
    // Ignore storage quota errors during offline fallback
  }
}

function formatSyncTime(isoString) {
  if (!isoString) return "Unknown time";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Helper to resolve "Block A › Ground Floor" parent hierarchy from a location map
function getLocationHierarchy(locationObj, locationMap) {
  if (!locationObj) {
    return { roomName: "Unassigned Location", parentPath: null };
  }

  const parents = [];
  const visited = new Set([locationObj.location_id]);
  let currentParentId = locationObj.parent_location_id;

  while (
    currentParentId &&
    locationMap[currentParentId] &&
    !visited.has(currentParentId)
  ) {
    visited.add(currentParentId);
    const parentNode = locationMap[currentParentId];
    parents.unshift(parentNode.location_name);
    currentParentId = parentNode.parent_location_id;
  }

  return {
    roomName: locationObj.location_name,
    parentPath: parents.length > 0 ? parents.join(" › ") : null,
  };
}

// Pure async helper outside component (no setState inside)
async function loadEvacuationOrdersData(schoolId) {
  const [ordersRes, locationsRes, immovableRes, schoolRes] = await Promise.all([
    supabase
      .from("evacuation_orders")
      .select(
        `
        order_id,
        asset_id,
        priority_rank,
        mcda_score,
        status,
        handled_by_name,
        created_at,
        updated_at,
        assets (
          asset_name,
          criticality_level,
          acquisition_price
        ),
        from_location:locations!evacuation_orders_from_location_id_fkey (
          location_id,
          location_name,
          parent_location_id
        ),
        target_location:locations!evacuation_orders_target_location_id_fkey (
          location_id,
          location_name,
          parent_location_id
        )
      `,
      )
      .eq("school_id", schoolId)
      .neq("status", "cancelled")
      .neq("status", "returned")
      .order("priority_rank", { ascending: true }),

    supabase
      .from("locations")
      .select("location_id, location_name, parent_location_id")
      .eq("school_id", schoolId),

    supabase
      .from("assets")
      .select("asset_id, asset_name, status, location_id, immovable_reason")
      .eq("school_id", schoolId)
      .eq("is_movable", false)
      .in("status", ["Active", "Safe"])
      .order("asset_name", { ascending: true }),

    supabase
      .from("schools")
      .select("school_name")
      .eq("school_id", schoolId)
      .maybeSingle()
      .then(
        (res) => res,
        () => ({ data: null, error: null }),
      ),
  ]);

  if (ordersRes.error) throw ordersRes.error;
  if (locationsRes.error) throw locationsRes.error;
  if (immovableRes.error) throw immovableRes.error;

  const schoolName =
    !schoolRes?.error && typeof schoolRes?.data?.school_name === "string"
      ? schoolRes.data.school_name.trim()
      : "";

  const rawOrders = ordersRes.data || [];

  // Isolate only the current/latest evacuation wave so prior emergencies don't mix in
  const activeWaveOrders = rawOrders.filter((o) =>
    ["pending", "in_progress"].includes(o.status),
  );

  let currentWaveOrders = rawOrders;
  if (activeWaveOrders.length > 0) {
    const earliestActiveMs = Math.min(
      ...activeWaveOrders.map((o) =>
        o.created_at ? new Date(o.created_at).getTime() : 0,
      ),
    );
    currentWaveOrders = rawOrders.filter((o) => {
      const orderMs = o.created_at ? new Date(o.created_at).getTime() : 0;
      return orderMs >= earliestActiveMs - 10000;
    });
  } else if (rawOrders.length > 0) {
    // When 100% evacuated, show only the most recently completed wave
    const latestCompletedMs = Math.max(
      ...rawOrders.map((o) =>
        o.created_at ? new Date(o.created_at).getTime() : 0,
      ),
    );
    currentWaveOrders = rawOrders.filter((o) => {
      const orderMs = o.created_at ? new Date(o.created_at).getTime() : 0;
      return orderMs >= latestCompletedMs - 10000;
    });
  }

  const locLookup = {};
  (locationsRes.data || []).forEach((loc) => {
    locLookup[loc.location_id] = loc;
  });

  return {
    orders: currentWaveOrders,
    locationMap: locLookup,
    protectInPlaceAssets: immovableRes.data || [],
    schoolName,
  };
}

export default function EvacuationTracker({
  schoolId,
  userRole = "",
  currentUserName = "Staff Member",
}) {
  const [orders, setOrders] = useState([]);
  const [locationMap, setLocationMap] = useState({});
  const [protectInPlaceAssets, setProtectInPlaceAssets] = useState([]);
  const [schoolName, setSchoolName] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [actionError, setActionError] = useState(null);

  // Offline & Snapshot state
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );
  const [isUsingCache, setIsUsingCache] = useState(false);
  const [isOfflineDraft, setIsOfflineDraft] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState(null);
  const [pendingQueueCount, setPendingQueueCount] = useState(
    () => readOutbox(schoolId).length,
  );

  // Filter & Admin Controls
  const [selectedRoom, setSelectedRoom] = useState("ALL");
  const [hideEvacuated, setHideEvacuated] = useState(false);
  const [confirmStandDown, setConfirmStandDown] = useState(false);
  const [isStandingDown, setIsStandingDown] = useState(false);

  const canCommandEvacuation = COMMAND_ROLES.includes(userRole.toLowerCase());
  const staffDisplayName = currentUserName?.trim() || "Staff Member";

  // Replay any offline-queued status updates for real server orders when connection returns
  const flushOutbox = useCallback(async () => {
    if (!schoolId || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return;
    }

    const queue = readOutbox(schoolId);
    setPendingQueueCount(queue.length);
    if (queue.length === 0) return;

    const remaining = [];
    for (const item of queue) {
      if (String(item.orderId).startsWith("draft-")) {
        // Draft IDs do not exist in Supabase yet; preserve until Reconnect to Server
        remaining.push(item);
        continue;
      }
      try {
        const { error } = await supabase
          .from("evacuation_orders")
          .update({
            status: item.nextStatus,
            handled_by_name: item.assignedName,
            updated_at: item.updatedAt,
          })
          .eq("order_id", item.orderId);

        if (error) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }

    writeOutbox(schoolId, remaining);
    setPendingQueueCount(remaining.length);
  }, [schoolId]);

  const fetchOrders = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setActionError(null);

    const cached = readSnapshot(schoolId);
    if (cached && orders.length === 0) {
      setOrders(cached.orders);
      setLocationMap(cached.locationMap);
      setProtectInPlaceAssets(cached.protectInPlaceAssets || []);
      if (cached.schoolName) setSchoolName(cached.schoolName);
      setLastSyncedAt(cached.cachedAt);
      setIsOfflineDraft(Boolean(cached.isOfflineDraft));
    }

    try {
      await flushOutbox();
      const {
        orders: waveOrders,
        locationMap: locLookup,
        protectInPlaceAssets: immovableList,
        schoolName: loadedSchoolName,
      } = await loadEvacuationOrdersData(schoolId);
      const resolvedSchoolName =
        loadedSchoolName || cached?.schoolName || "";

      const currentCached = readSnapshot(schoolId);
      if (
        (currentCached?.isOfflineDraft || isOfflineDraft) &&
        waveOrders.length === 0
      ) {
        setProtectInPlaceAssets(immovableList);
        if (resolvedSchoolName) setSchoolName(resolvedSchoolName);
        setIsOfflineDraft(true);
        setIsUsingCache(true);
        setActionError(
          "Local draft preserved — click 'Reconnect to Server' to push it to Supabase.",
        );
        return;
      }

      setLocationMap(locLookup);
      setOrders(waveOrders);
      setProtectInPlaceAssets(immovableList);
      if (resolvedSchoolName) setSchoolName(resolvedSchoolName);
      const savedAt = writeSnapshot(
        schoolId,
        waveOrders,
        locLookup,
        false,
        immovableList,
        resolvedSchoolName,
      );
      setLastSyncedAt(savedAt || new Date().toISOString());
      setIsUsingCache(false);
      setIsOfflineDraft(false);
    } catch (error) {
      console.error("Error fetching evacuation orders:", error.message);
      if (cached) {
        setOrders(cached.orders);
        setLocationMap(cached.locationMap);
        setProtectInPlaceAssets(cached.protectInPlaceAssets || []);
        if (cached.schoolName) setSchoolName(cached.schoolName);
        setLastSyncedAt(cached.cachedAt);
        setIsOfflineDraft(Boolean(cached.isOfflineDraft));
        setIsUsingCache(true);
        setActionError(
          "Offline or unreachable — showing the last cached evacuation wave.",
        );
      } else {
        setActionError(
          "Failed to load live evacuation orders. Please refresh.",
        );
      }
    } finally {
      setLoading(false);
    }
  }, [schoolId, orders.length, flushOutbox, isOfflineDraft]);

  // Browser online/offline listeners
  useEffect(() => {
    if (typeof window === "undefined") return;

    const handleOnline = () => {
      setIsOnline(true);
      const cached = readSnapshot(schoolId);
      if (cached?.isOfflineDraft) {
        setIsOfflineDraft(true);
        setIsUsingCache(true);
        setActionError(
          "Back online — click 'Reconnect to Server' to publish your local draft and preserve offline statuses.",
        );
        return;
      }
      flushOutbox().then(() => fetchOrders());
    };
    const handleOffline = () => {
      setIsOnline(false);
      setIsUsingCache(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [schoolId, flushOutbox, fetchOrders]);

  // Initial load (with instant cache hydration) + Supabase Realtime subscription
  useEffect(() => {
    if (!schoolId) return;
    let ignore = false;

    const syncFromServer = async () => {
      const offlineNow = typeof navigator !== "undefined" && !navigator.onLine;
      const cached = readSnapshot(schoolId);
      const queuedCount = readOutbox(schoolId).length;

      if (!ignore) {
        setPendingQueueCount(queuedCount);
        if (cached) {
          setOrders((prev) => (prev.length > 0 ? prev : cached.orders));
          setLocationMap((prev) =>
            Object.keys(prev).length > 0 ? prev : cached.locationMap,
          );
          setProtectInPlaceAssets((prev) =>
            prev.length > 0 ? prev : cached.protectInPlaceAssets || [],
          );
          if (cached.schoolName) {
            setSchoolName((prev) => prev || cached.schoolName);
          }
          setLastSyncedAt((prev) => prev || cached.cachedAt);
          setIsOfflineDraft(Boolean(cached.isOfflineDraft));
        }
        if (offlineNow) {
          setIsOnline(false);
          setIsUsingCache(true);
          setLoading(false);
          return;
        }
      }

      try {
        await flushOutbox();
        const {
          orders: waveOrders,
          locationMap: locLookup,
          protectInPlaceAssets: immovableList,
          schoolName: loadedSchoolName,
        } = await loadEvacuationOrdersData(schoolId);
        if (ignore) return;
        const resolvedSchoolName =
          loadedSchoolName || cached?.schoolName || "";

        const currentCached = readSnapshot(schoolId);
        if (currentCached?.isOfflineDraft && waveOrders.length === 0) {
          setProtectInPlaceAssets(immovableList);
          if (resolvedSchoolName) setSchoolName(resolvedSchoolName);
          setIsOfflineDraft(true);
          setIsUsingCache(true);
          setIsOnline(true);
          setActionError(
            "Local draft preserved — click 'Reconnect to Server' to push it to Supabase.",
          );
          return;
        }

        setLocationMap(locLookup);
        setOrders(waveOrders);
        setProtectInPlaceAssets(immovableList);
        if (resolvedSchoolName) setSchoolName(resolvedSchoolName);
        const savedAt = writeSnapshot(
          schoolId,
          waveOrders,
          locLookup,
          false,
          immovableList,
          resolvedSchoolName,
        );
        setLastSyncedAt(savedAt || new Date().toISOString());
        setIsUsingCache(false);
        setIsOfflineDraft(false);
        setIsOnline(true);
        setActionError(null);
      } catch (error) {
        if (ignore) return;
        console.error("Error fetching evacuation orders:", error.message);
        const fallback = readSnapshot(schoolId);
        if (fallback) {
          setOrders(fallback.orders);
          setLocationMap(fallback.locationMap);
          setProtectInPlaceAssets(fallback.protectInPlaceAssets || []);
          if (fallback.schoolName) setSchoolName(fallback.schoolName);
          setLastSyncedAt(fallback.cachedAt);
          setIsOfflineDraft(Boolean(fallback.isOfflineDraft));
          setIsUsingCache(true);
          setActionError(
            "Offline or unreachable — showing the last cached evacuation wave.",
          );
        } else {
          setActionError(
            "Failed to load live evacuation orders. Please refresh.",
          );
        }
      } finally {
        if (!ignore) setLoading(false);
      }
    };

    const initialTimer = window.setTimeout(() => {
      syncFromServer();
    }, 0);

    window.addEventListener("evacuation_generated", syncFromServer);

    const channel = supabase
      .channel(`tracker-orders-${schoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "evacuation_orders",
          filter: `school_id=eq.${schoolId}`,
        },
        () => {
          syncFromServer();
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      window.clearTimeout(initialTimer);
      window.removeEventListener("evacuation_generated", syncFromServer);
      supabase.removeChannel(channel);
    };
  }, [schoolId, flushOutbox]);

  // Update a single asset's evacuation status (queues locally if offline)
  const handleStatusChange = async (orderId, nextStatus) => {
    setUpdatingId(orderId);
    setActionError(null);

    const assignedName = nextStatus === "pending" ? null : staffDisplayName;
    const updatedAt = new Date().toISOString();
    const matchedOrder = orders.find((o) => o.order_id === orderId);
    const assetId = matchedOrder?.asset_id ?? null;

    const applyLocalUpdate = (currentOrders) => {
      const updated = currentOrders.map((order) =>
        order.order_id === orderId
          ? {
              ...order,
              status: nextStatus,
              handled_by_name: assignedName,
              updated_at: updatedAt,
            }
          : order,
      );
      writeSnapshot(
        schoolId,
        updated,
        locationMap,
        isOfflineDraft,
        protectInPlaceAssets,
        schoolName,
      );
      return updated;
    };

    if (
      (typeof navigator !== "undefined" && !navigator.onLine) ||
      String(orderId).startsWith("draft-")
    ) {
      const queue = readOutbox(schoolId).filter((q) => q.orderId !== orderId);
      queue.push({ orderId, assetId, nextStatus, assignedName, updatedAt });
      writeOutbox(schoolId, queue);
      setPendingQueueCount(queue.length);
      setIsUsingCache(true);
      setOrders((prev) => applyLocalUpdate(prev));
      setUpdatingId(null);
      return;
    }

    try {
      const { error } = await supabase
        .from("evacuation_orders")
        .update({
          status: nextStatus,
          handled_by_name: assignedName,
          updated_at: updatedAt,
        })
        .eq("order_id", orderId);

      if (error) throw error;

      setOrders((prev) => applyLocalUpdate(prev));
    } catch (error) {
      console.error("Error updating evacuation order:", error.message);
      const queue = readOutbox(schoolId).filter((q) => q.orderId !== orderId);
      queue.push({ orderId, assetId, nextStatus, assignedName, updatedAt });
      writeOutbox(schoolId, queue);
      setPendingQueueCount(queue.length);
      setIsUsingCache(true);
      setOrders((prev) => applyLocalUpdate(prev));
      setActionError(
        `Saved offline (${queue.length} queued) — will sync once Supabase reconnects.`,
      );
    } finally {
      setUpdatingId(null);
    }
  };

  // Headmaster / Asset Teacher stand-down: closes remaining unmoved tasks while keeping evacuated records
  const handleEndEvacuation = async () => {
    setIsStandingDown(true);
    setActionError(null);

    try {
      const { error } = await supabase
        .from("evacuation_orders")
        .update({
          status: "cancelled",
          handled_by_name: `Closed by ${staffDisplayName}`,
          updated_at: new Date().toISOString(),
        })
        .eq("school_id", schoolId)
        .in("status", ["pending", "in_progress"]);

      if (error) throw error;

      setConfirmStandDown(false);
      await fetchOrders();
    } catch (error) {
      console.error("Error ending evacuation:", error.message);
      setActionError(`Failed to stand down evacuation: ${error.message}`);
    } finally {
      setIsStandingDown(false);
    }
  };

  const handleReconcileWithServer = async () => {
    if (!schoolId || !isOnline || isReconciling) return;
    setIsReconciling(true);
    setActionError(null);

    try {
      // 1. Preserve offline in_progress / evacuated choices by asset_id
      const preservedByAsset = new Map();
      orders.forEach((order) => {
        if (
          order.asset_id &&
          ["in_progress", "evacuated"].includes(order.status)
        ) {
          preservedByAsset.set(order.asset_id, {
            status: order.status,
            handled_by_name: order.handled_by_name || staffDisplayName,
            updated_at: order.updated_at || new Date().toISOString(),
          });
        }
      });

      const currentOutbox = readOutbox(schoolId);
      currentOutbox.forEach((item) => {
        const matchedOrder = orders.find((o) => o.order_id === item.orderId);
        const assetId = item.assetId || matchedOrder?.asset_id;
        if (assetId && ["in_progress", "evacuated"].includes(item.nextStatus)) {
          preservedByAsset.set(assetId, {
            status: item.nextStatus,
            handled_by_name: item.assignedName || staffDisplayName,
            updated_at: item.updatedAt || new Date().toISOString(),
          });
        }
      });

      // 2. Generate authoritative server wave via Postgres RPC
      const { error: rpcError } = await supabase.rpc(
        "generate_evacuation_plan",
        { p_school_id: schoolId },
      );
      if (rpcError) throw rpcError;

      // 3. Reload authoritative wave
      const {
        orders: serverOrders,
        locationMap: locLookup,
        protectInPlaceAssets: immovableList,
        schoolName: loadedSchoolName,
      } = await loadEvacuationOrdersData(schoolId);
      const resolvedSchoolName = loadedSchoolName || schoolName || "";

      // 4. Re-apply preserved statuses to matching asset_ids
      let mergedOrders = serverOrders;
      const remainingOutbox = currentOutbox.filter((item) => {
        const matchedOrder = orders.find((o) => o.order_id === item.orderId);
        const assetId = item.assetId || matchedOrder?.asset_id;
        return !assetId || !preservedByAsset.has(assetId);
      });

      if (preservedByAsset.size > 0) {
        mergedOrders = await Promise.all(
          serverOrders.map(async (order) => {
            const saved = preservedByAsset.get(order.asset_id);
            if (!saved) return order;

            const { error: updateError } = await supabase
              .from("evacuation_orders")
              .update({
                status: saved.status,
                handled_by_name: saved.handled_by_name,
                updated_at: saved.updated_at,
              })
              .eq("order_id", order.order_id);

            if (updateError) {
              remainingOutbox.push({
                orderId: order.order_id,
                assetId: order.asset_id,
                nextStatus: saved.status,
                assignedName: saved.handled_by_name,
                updatedAt: saved.updated_at,
              });
              return order;
            }

            return {
              ...order,
              status: saved.status,
              handled_by_name: saved.handled_by_name,
              updated_at: saved.updated_at,
            };
          }),
        );
      }

      writeOutbox(schoolId, remainingOutbox);
      setPendingQueueCount(remainingOutbox.length);
      setLocationMap(locLookup);
      setOrders(mergedOrders);
      setProtectInPlaceAssets(immovableList);
      if (resolvedSchoolName) setSchoolName(resolvedSchoolName);
      const savedAt = writeSnapshot(
        schoolId,
        mergedOrders,
        locLookup,
        false,
        immovableList,
        resolvedSchoolName,
      );
      setLastSyncedAt(savedAt || new Date().toISOString());
      setIsUsingCache(false);
      setIsOfflineDraft(false);
      window.dispatchEvent(new Event("evacuation_generated"));
    } catch (error) {
      console.error("Failed to reconnect evacuation draft:", error);
      setActionError(
        `Reconnect failed: ${error.message}. Your local draft is still preserved.`,
      );
    } finally {
      setIsReconciling(false);
    }
  };

  // Build unique list of origin rooms for the room filter dropdown
  const originRooms = useMemo(() => {
    const roomCounts = {};
    orders.forEach((o) => {
      const roomName = o.from_location?.location_name || "Unassigned Location";
      roomCounts[roomName] = (roomCounts[roomName] || 0) + 1;
    });
    return Object.entries(roomCounts).sort((a, b) => a[0].localeCompare(b[0]));
  }, [orders]);

  // Apply room and "hide evacuated" filters
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const roomName =
        order.from_location?.location_name || "Unassigned Location";
      if (selectedRoom !== "ALL" && roomName !== selectedRoom) return false;
      if (hideEvacuated && order.status === "evacuated") return false;
      return true;
    });
  }, [orders, selectedRoom, hideEvacuated]);

  const handleDownloadPdf = useCallback(() => {
    const mappedTasks = orders.map((o) => {
      const origin = getLocationHierarchy(o.from_location, locationMap);
      const dest = o.target_location
        ? getLocationHierarchy(o.target_location, locationMap)
        : { roomName: "Designated Safe Zone", parentPath: null };

      return {
        rank: o.priority_rank,
        mcda_score: o.mcda_score,
        asset_name: o.assets?.asset_name,
        asset_id: o.asset_id,
        from_location: origin.parentPath
          ? `${origin.parentPath} › ${origin.roomName}`
          : origin.roomName,
        to_location: dest.parentPath
          ? `${dest.parentPath} › ${dest.roomName}`
          : dest.roomName,
        status: o.status,
        handled_by_name: o.handled_by_name || null,
      };
    });

    exportEvacuationPdf({
      schoolName: schoolName || "School Evacuation Plan",
      allTasks: mappedTasks,
    });
  }, [orders, locationMap, schoolName]);

  if (loading && orders.length === 0 && protectInPlaceAssets.length === 0) {
    return (
      <div className="mt-8 p-6 text-center text-slate-500 animate-pulse font-medium">
        Loading live evacuation task list...
      </div>
    );
  }

  // Hide completely if no evacuation orders and no protect-in-place assets exist
  if (orders.length === 0 && protectInPlaceAssets.length === 0) {
    return null;
  }

  const activeOrders = orders.filter((o) => o.status !== "cancelled");
  const evacuatedCount = activeOrders.filter(
    (o) => o.status === "evacuated",
  ).length;
  const inProgressCount = activeOrders.filter(
    (o) => o.status === "in_progress",
  ).length;
  const remainingActiveCount = activeOrders.filter((o) =>
    ["pending", "in_progress"].includes(o.status),
  ).length;
  const progress =
    activeOrders.length > 0
      ? Math.round((evacuatedCount / activeOrders.length) * 100)
      : 100;

  return (
    <div className="fade-in space-y-6">
      {/* Header & Admin Stand-Down Controls */}
      <PageHeader
        className="mb-0"
        title="Live Evacuation Task Board"
        subtitle="Claim assets as you move them so staff can coordinate across rooms in real time."
        badge={
          <>
            {remainingActiveCount > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider bg-red-100 text-red-700 px-2.5 py-0.5 rounded-full">
                <span className="w-2 h-2 rounded-full bg-red-600 animate-ping" />
                Active Emergency
              </span>
            ) : (
              <Badge variant="success" icon={ShieldCheckIcon}>
                All Clear
              </Badge>
            )}
            {!isOnline || isUsingCache ? (
              <Badge variant="warning" icon={WifiIcon}>
                Offline Snapshot
              </Badge>
            ) : null}
            {isOfflineDraft ? (
              <Badge variant="warning">Local Draft</Badge>
            ) : null}
          </>
        }
        actions={
          <>
            {canCommandEvacuation && isOnline && isOfflineDraft && (
              <Button
                variant="primary"
                className="px-3.5 py-2 text-sm"
                onClick={handleReconcileWithServer}
                disabled={isReconciling}
              >
                <ArrowPathIcon
                  className={`w-4 h-4 ${isReconciling ? "animate-spin" : ""}`}
                />
                {isReconciling ? "Reconnecting..." : "Reconnect to Server"}
              </Button>
            )}

            {canCommandEvacuation &&
              remainingActiveCount > 0 &&
              !confirmStandDown && (
                <Button
                  variant="danger"
                  className="px-3.5 py-2 text-sm"
                  onClick={() => setConfirmStandDown(true)}
                  disabled={!isOnline}
                >
                  <ExclamationTriangleIcon className="w-4 h-4" />
                  End Evacuation
                </Button>
              )}

            <Button
              type="button"
              variant="secondary"
              className="px-3.5 py-2 text-sm"
              onClick={handleDownloadPdf}
              disabled={orders.length === 0}
            >
              <ArrowDownTrayIcon className="w-4 h-4" />
              Download PDF
            </Button>
          </>
        }
      />

      {/* Offline Fallback Banner */}
      {(!isOnline || isUsingCache || pendingQueueCount > 0) && (
        <div className="px-5 py-3.5 sm:px-6 bg-amber-50 border border-amber-300 text-amber-950 text-sm rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <span className="font-bold">Offline Mode:</span> Displaying cached
            evacuation snapshot
            {lastSyncedAt
              ? ` (last synced at ${formatSyncTime(lastSyncedAt)})`
              : ""}
            .
            {pendingQueueCount > 0
              ? ` ${pendingQueueCount} status update(s) queued to sync automatically.`
              : ""}
          </div>
          <span className="text-xs font-mono text-amber-800 shrink-0">
            PDF export still available
          </span>
        </div>
      )}

      {/* Two-step confirmation banner for Headmaster / Asset Teacher Stand-Down */}
      {confirmStandDown && (
        <div className="px-5 py-3.5 sm:px-6 bg-red-50 border border-red-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-sm text-red-900">
            <span className="font-bold">Confirm Emergency Stand-Down?</span>{" "}
            This will cancel the remaining{" "}
            <span className="font-bold">{remainingActiveCount}</span> unmoved
            tasks and clear the live emergency alert for all staff. Evacuated
            logs will be preserved.
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button
              variant="danger"
              onClick={handleEndEvacuation}
              disabled={isStandingDown || !isOnline}
            >
              {isStandingDown ? "Closing..." : "Confirm Stand Down"}
            </Button>
            <Button
              variant="secondary"
              onClick={() => setConfirmStandDown(false)}
              disabled={isStandingDown}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {actionError && (
        <div className="px-5 py-3.5 sm:px-6 bg-amber-50 border border-amber-300 text-amber-900 text-sm rounded-lg">
          {actionError}
        </div>
      )}

      {orders.length > 0 && (
        <Card className="p-0 overflow-hidden border-t-4 border-t-red-600 border-slate-200 shadow-sm">
          {/* Summary Metrics & Filter Bar */}
          <div className="px-5 py-4 sm:px-6 bg-slate-50 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center justify-between text-sm mb-1.5">
                <span className="font-bold text-slate-800">
                  {evacuatedCount} of {activeOrders.length} Assets Evacuated (
                  {progress}%)
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {inProgressCount} in transit ·{" "}
                  {remainingActiveCount - inProgressCount} waiting
                </span>
              </div>
              <div className="bg-slate-200 w-full h-2.5 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-500 ${
                    progress === 100 ? "bg-emerald-500" : "bg-teal-600"
                  }`}
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            {/* Room Filter & Hide Completed Toggle */}
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <div className="flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5">
                <FunnelIcon className="w-4 h-4 text-slate-400" />
                <select
                  value={selectedRoom}
                  onChange={(e) => setSelectedRoom(e.target.value)}
                  className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none"
                  aria-label="Filter by origin room"
                >
                  <option value="ALL">All Origin Rooms ({orders.length})</option>
                  {originRooms.map(([room, count]) => (
                    <option key={room} value={room}>
                      {room} ({count})
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none bg-white border border-slate-300 rounded-lg px-3 py-1.5 hover:bg-slate-50">
                <input
                  type="checkbox"
                  checked={hideEvacuated}
                  onChange={(e) => setHideEvacuated(e.target.checked)}
                  className="rounded text-teal-600 focus:ring-teal-500"
                />
                Hide Evacuated
              </label>
            </div>
          </div>

          {/* MCDA Ranking Justification Note */}
          <div className="px-5 py-2.5 sm:px-6 bg-teal-50/60 border-b border-teal-100 text-xs text-slate-600 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong className="text-teal-800">
                MCDA Priority Justification:
              </strong>{" "}
              Ranked by weighted score (50% Elevation Risk + 30% Criticality +
              20% Value) and routed to same-block safe zones first with capacity
              overflow.
            </span>
            <span className="font-mono text-[11px] text-teal-700 font-semibold">
              Higher score = Earlier evacuation
            </span>
          </div>

          {/* Evacuation Routing Table */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1060px] table-fixed text-left border-collapse">
              <colgroup>
                {EVACUATION_TABLE_COLS.map((widthClass, idx) => (
                  <col key={idx} className={widthClass} />
                ))}
              </colgroup>
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200">
                  <th className="pl-5 pr-3 sm:pl-6 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    Rank
                  </th>
                  <th className="px-3 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    Asset & Tag ID
                  </th>
                  <th className="px-3 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    MCDA Score
                  </th>
                  <th className="px-3 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    From
                  </th>
                  <th className="px-3 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    Destination
                  </th>
                  <th className="px-3 py-3.5 text-xs font-bold text-slate-500 uppercase">
                    Status & Handler
                  </th>
                  <th className="pl-3 pr-5 sm:pr-6 py-3.5 text-xs font-bold text-slate-500 uppercase text-right">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredOrders.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-8 sm:px-6 text-center text-sm text-slate-500"
                    >
                      No evacuation tasks match the current room or status
                      filter.
                    </td>
                  </tr>
                ) : (
                  filteredOrders.map((order) => {
                    const isEvacuated = order.status === "evacuated";
                    const isInProgress = order.status === "in_progress";
                    const isCancelled = order.status === "cancelled";
                    const isRowUpdating = updatingId === order.order_id;

                    const origin = getLocationHierarchy(
                      order.from_location,
                      locationMap,
                    );
                    const destination = order.target_location
                      ? getLocationHierarchy(order.target_location, locationMap)
                      : { roomName: "Designated Safe Zone", parentPath: null };

                    return (
                      <tr
                        key={order.order_id}
                        className={`transition-colors ${
                          isEvacuated || isCancelled
                            ? "bg-slate-50/70 opacity-75"
                            : isInProgress
                              ? "bg-amber-50/40"
                              : "hover:bg-slate-50"
                        }`}
                      >
                        {/* Col 1: Priority Rank */}
                        <td className="pl-5 pr-3 sm:pl-6 py-3.5 align-top">
                          <span
                            className={`inline-flex items-center justify-center w-8 h-8 rounded-lg font-mono text-sm font-bold ${
                              isEvacuated || isCancelled
                                ? "bg-slate-200 text-slate-500"
                                : order.priority_rank <= 3
                                  ? "bg-red-100 text-red-700 border border-red-200"
                                  : "bg-slate-100 text-slate-700 border border-slate-200"
                            }`}
                          >
                            #{order.priority_rank}
                          </span>
                        </td>

                        {/* Col 2: Asset Name + Asset ID */}
                        <td className="px-3 py-3.5 align-top">
                          <div className="font-bold text-slate-900">
                            {order.assets?.asset_name || "Unknown Asset"}
                          </div>
                          <div className="flex flex-wrap items-center gap-2 mt-1">
                            <span className="font-mono text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded border border-slate-200 break-all">
                              {order.asset_id}
                            </span>
                            {order.assets?.criticality_level >= 4 &&
                              !isEvacuated && (
                                <span className="text-[11px] font-semibold text-red-600">
                                  High Criticality
                                </span>
                              )}
                          </div>
                        </td>

                        {/* Col 3: MCDA Score & Justification */}
                        <td className="px-3 py-3.5 align-top">
                          <div className="font-mono text-sm font-bold text-teal-700">
                            {order.mcda_score != null
                              ? Number(order.mcda_score).toFixed(4)
                              : "—"}
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 space-y-0.5">
                            <div>
                              Crit:{" "}
                              <span className="font-semibold text-slate-700">
                                {order.assets?.criticality_level ?? 3}/5
                              </span>
                            </div>
                            {order.assets?.acquisition_price != null && (
                              <div>
                                Val:{" "}
                                <span className="font-semibold text-slate-700">
                                  RM{" "}
                                  {Number(
                                    order.assets.acquisition_price,
                                  ).toLocaleString()}
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* Col 4: Origin Room */}
                        <td className="px-3 py-3.5 align-top">
                          <div className="bg-red-50/70 border border-red-200/80 rounded-lg px-2.5 py-1.5">
                            {origin.parentPath && (
                              <div className="text-[11px] font-medium text-red-600/80">
                                {origin.parentPath}
                              </div>
                            )}
                            <div className="text-xs font-bold text-slate-800 flex items-center gap-1">
                              <MapPinIcon className="w-3.5 h-3.5 text-red-500 shrink-0" />
                              <span className="min-w-0 break-words">
                                {origin.roomName}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Col 5: Destination Safe Zone */}
                        <td className="px-3 py-3.5 align-top">
                          <div className="bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-2.5 py-1.5">
                            {destination.parentPath && (
                              <div className="text-[11px] font-medium text-emerald-700/80">
                                {destination.parentPath}
                              </div>
                            )}
                            <div className="text-xs font-bold text-emerald-900 flex items-center gap-1">
                              <ShieldCheckIcon className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              <span className="min-w-0 break-words">
                                {destination.roomName}
                              </span>
                            </div>
                          </div>
                        </td>

                        {/* Col 6: Status Badge + Staff Attribution */}
                        <td className="px-3 py-3.5 align-top">
                          {isEvacuated ? (
                            <div>
                              <Badge variant="success" icon={CheckCircleIcon}>
                                Evacuated
                              </Badge>
                              {order.handled_by_name && (
                                <p className="text-xs text-slate-500 mt-1">
                                  By{" "}
                                  <span className="font-medium text-slate-700">
                                    {order.handled_by_name}
                                  </span>
                                </p>
                              )}
                            </div>
                          ) : isInProgress ? (
                            <div>
                              <Badge variant="brand" icon={HandRaisedIcon}>
                                In Progress
                              </Badge>
                              {order.handled_by_name && (
                                <p className="text-xs text-amber-800 mt-1">
                                  Claimed by{" "}
                                  <span className="font-semibold">
                                    {order.handled_by_name}
                                  </span>
                                </p>
                              )}
                            </div>
                          ) : isCancelled ? (
                            <div>
                              <Badge variant="warning">Stood Down</Badge>
                              {order.handled_by_name && (
                                <p className="text-xs text-slate-500 mt-1">
                                  {order.handled_by_name}
                                </p>
                              )}
                            </div>
                          ) : (
                            <Badge variant="warning" icon={ClockIcon}>
                              Pending Rescue
                            </Badge>
                          )}
                        </td>

                        {/* Col 7: Interactive Task Buttons */}
                        <td className="pl-3 pr-5 sm:pr-6 py-3.5 align-top text-right">
                          {!isEvacuated && !isCancelled && (
                            <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() =>
                                  handleStatusChange(
                                    order.order_id,
                                    isInProgress ? "pending" : "in_progress",
                                  )
                                }
                                disabled={isRowUpdating}
                                aria-pressed={isInProgress}
                                title={
                                  isInProgress
                                    ? `Moving Now (${order.handled_by_name || staffDisplayName}) — click to release`
                                    : "Moving Now — claim this asset"
                                }
                                aria-label={
                                  isInProgress
                                    ? `Release Moving Now claim for ${order.assets?.asset_name || order.asset_id}`
                                    : `Claim ${order.assets?.asset_name || order.asset_id} as Moving Now`
                                }
                                className={`inline-flex items-center justify-center h-9 w-9 rounded-md border transition-colors shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 ${
                                  isInProgress
                                    ? "bg-amber-100 border-amber-400 text-amber-800 hover:bg-amber-200/80 shadow-xs"
                                    : "bg-white border-slate-300 text-slate-600 hover:bg-slate-50 hover:text-slate-900 hover:border-slate-400"
                                }`}
                              >
                                <HandRaisedIcon className="w-4 h-4" />
                              </button>

                              <Button
                                type="button"
                                variant="primary"
                                size="sm"
                                onClick={() =>
                                  handleStatusChange(
                                    order.order_id,
                                    "evacuated",
                                  )
                                }
                                disabled={isRowUpdating}
                                className="h-9 px-3 whitespace-nowrap shrink-0"
                              >
                                <CheckCircleIcon className="w-4 h-4 shrink-0" />
                                {isRowUpdating ? "Saving..." : "Evacuated"}
                              </Button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Protect-in-Place Section for Immovable Assets */}
      {protectInPlaceAssets.length > 0 && (
        <Card className="p-0 overflow-hidden border-t-4 border-t-amber-500 border-slate-200 shadow-sm">
          <div className="px-5 py-4 sm:px-6 bg-amber-50/70 border-b border-amber-200 flex items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-bold text-slate-800">
                Protect-in-Place Assets ({protectInPlaceAssets.length})
              </h4>
              <p className="text-xs text-slate-600 mt-0.5">
                Excluded from evacuation orders and safe-room capacity. Elevate,
                sandbag, or shield these items in place.
              </p>
            </div>
            <Badge variant="warning">Non-Movable</Badge>
          </div>
          <div className="divide-y divide-slate-100">
            {protectInPlaceAssets.map((item) => {
              const loc = getLocationHierarchy(
                item.location_id ? locationMap[item.location_id] : null,
                locationMap,
              );
              return (
                <div
                  key={item.asset_id}
                  className="px-5 py-3.5 sm:px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-slate-900 text-sm">
                      {item.asset_name}{" "}
                      <span className="font-mono text-xs text-slate-500 ml-1">
                        {item.asset_id}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {loc.parentPath ? `${loc.parentPath} › ` : ""}
                      {loc.roomName} · {item.status}
                    </div>
                  </div>
                  <div className="text-xs font-medium text-amber-900 bg-amber-100/80 border border-amber-200 rounded-lg px-3 py-1.5">
                    {item.immovable_reason || "Marked immovable"}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
