import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../supabaseClient";
import Card from "../components/ui/Card";
import Badge from "../components/ui/Badge";
import Button from "../components/ui/Button";
import EditAssetModal from "../features/assets/EditAssetModal";
import {
  BuildingOffice2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";

const UNASSIGNED_KEY = "unassigned";

function computeElevations(locations) {
  const byId = {};
  locations.forEach((loc) => {
    byId[loc.location_id] = loc;
  });

  const memo = {};
  const resolve = (locId, visited = new Set()) => {
    if (!locId || !byId[locId]) return 0;
    if (memo[locId] !== undefined) return memo[locId];
    if (visited.has(locId)) return Number(byId[locId].elevation_offset) || 0;

    visited.add(locId);
    const loc = byId[locId];
    const offset = Number(loc.elevation_offset) || 0;
    const total = loc.parent_location_id
      ? resolve(loc.parent_location_id, visited) + offset
      : offset;

    memo[locId] = total;
    return total;
  };

  locations.forEach((loc) => resolve(loc.location_id));
  return memo;
}

function getStatusVariant(status) {
  if (status === "Active" || status === "Safe") return "success";
  if (status === "Under Maintenance" || status === "Audit Requested") {
    return "warning";
  }
  if (status === "Broken" || status === "Lost") return "danger";
  return "brand";
}

async function fetchLocationAssetsData(schoolId) {
  const [locRes, assetRes] = await Promise.all([
    supabase
      .from("locations")
      .select(
        "location_id, location_name, location_type, parent_location_id, elevation_offset, is_safe_zone, max_capacity",
      )
      .eq("school_id", schoolId)
      .order("location_name", { ascending: true }),
    supabase
      .from("assets")
      .select(
        "asset_id, asset_name, category, status, location_id, is_movable, immovable_reason, criticality_level, acquisition_price",
      )
      .eq("school_id", schoolId)
      .order("asset_name", { ascending: true }),
  ]);

  if (locRes.error) throw locRes.error;
  if (assetRes.error) throw assetRes.error;

  return {
    locs: locRes.data || [],
    assetsData: assetRes.data || [],
  };
}

export default function AssetsByLocation({ schoolId }) {
  const [locations, setLocations] = useState([]);
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [safeZonesOnly, setSafeZonesOnly] = useState(false);
  const [immovableOnly, setImmovableOnly] = useState(false);

  // Collapsible state
  const [expandedBlocks, setExpandedBlocks] = useState({});
  const [expandedFloors, setExpandedFloors] = useState({});
  const [expandedRooms, setExpandedRooms] = useState({});

  // Modal state
  const [editingAsset, setEditingAsset] = useState(null);

  const applyFetchedData = useCallback((locs, assetsData) => {
    setLocations(locs);
    setAssets(assetsData);

    // Expand top-level blocks by default so the screen feels alive immediately
    const defaultBlocks = {};
    locs
      .filter((l) => l.location_type === "block" || !l.parent_location_id)
      .forEach((b) => {
        defaultBlocks[String(b.location_id)] = true;
      });
    setExpandedBlocks((prev) =>
      Object.keys(prev).length > 0 ? prev : defaultBlocks,
    );
  }, []);

  const loadData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    setError(null);

    try {
      const { locs, assetsData } = await fetchLocationAssetsData(schoolId);
      applyFetchedData(locs, assetsData);
    } catch (err) {
      setError(err.message || "Failed to load location asset roster.");
    } finally {
      setLoading(false);
    }
  }, [schoolId, applyFetchedData]);

  useEffect(() => {
    if (!schoolId) return;
    let ignore = false;

    (async () => {
      try {
        const { locs, assetsData } = await fetchLocationAssetsData(schoolId);
        if (ignore) return;
        setError(null);
        applyFetchedData(locs, assetsData);
      } catch (err) {
        if (ignore) return;
        setError(err.message || "Failed to load location asset roster.");
      } finally {
        if (!ignore) setLoading(false);
      }
    })();

    return () => {
      ignore = true;
    };
  }, [schoolId, applyFetchedData]);

  const elevationMap = useMemo(() => computeElevations(locations), [locations]);

  // Filter assets first
  const filteredAssets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return assets.filter((a) => {
      if (immovableOnly && a.is_movable !== false) return false;
      if (q) {
        const matchesTag = String(a.asset_id || "").toLowerCase().includes(q);
        const matchesName = String(a.asset_name || "")
          .toLowerCase()
          .includes(q);
        const matchesCat = String(a.category || "")
          .toLowerCase()
          .includes(q);
        if (!matchesTag && !matchesName && !matchesCat) return false;
      }
      return true;
    });
  }, [assets, searchQuery, immovableOnly]);

  // Build Block -> Floor -> Room hierarchy
  const hierarchy = useMemo(() => {
    const locById = new Map();
    locations.forEach((l) => locById.set(l.location_id, l));

    const resolveBlockAndFloor = (locId) => {
      if (!locId || !locById.has(locId)) {
        return {
          blockKey: UNASSIGNED_KEY,
          floorKey: UNASSIGNED_KEY,
          roomKey: UNASSIGNED_KEY,
        };
      }

      const chain = [];
      const visited = new Set();
      let curr = locById.get(locId);
      while (curr && !visited.has(curr.location_id)) {
        visited.add(curr.location_id);
        chain.unshift(curr);
        curr = curr.parent_location_id
          ? locById.get(curr.parent_location_id)
          : null;
      }

      const block = chain[0] || null;
      const floor = chain.length >= 3 ? chain[chain.length - 2] : null;
      const room = chain[chain.length - 1] || null;

      return {
        blockKey: block ? String(block.location_id) : UNASSIGNED_KEY,
        floorKey: floor ? String(floor.location_id) : "direct",
        roomKey: room ? String(room.location_id) : UNASSIGNED_KEY,
      };
    };

    const blocks = new Map();

    const ensureBlock = (key, label, elevation = null) => {
      if (!blocks.has(key)) {
        blocks.set(key, {
          key,
          label,
          elevation,
          assetCount: 0,
          pipCount: 0,
          floors: new Map(),
        });
      }
      return blocks.get(key);
    };

    // Seed known blocks/floors/rooms so safe zones appear even if empty
    locations.forEach((loc) => {
      if (loc.location_type === "block" || !loc.parent_location_id) {
        ensureBlock(
          String(loc.location_id),
          loc.location_name,
          elevationMap[loc.location_id] ?? 0,
        );
      }
    });

    const ensureFloor = (blockObj, key, label, elevation = null) => {
      if (!blockObj.floors.has(key)) {
        blockObj.floors.set(key, {
          key,
          label,
          elevation,
          assetCount: 0,
          pipCount: 0,
          rooms: new Map(),
        });
      }
      return blockObj.floors.get(key);
    };

    const ensureRoom = (floorObj, key, locObj) => {
      if (!floorObj.rooms.has(key)) {
        floorObj.rooms.set(key, {
          key,
          location: locObj,
          label: locObj ? locObj.location_name : "Unassigned Room",
          elevation: locObj ? elevationMap[locObj.location_id] ?? 0 : null,
          isSafeZone: Boolean(locObj?.is_safe_zone),
          maxCapacity: locObj?.max_capacity ?? null,
          assets: [],
          pipCount: 0,
        });
      }
      return floorObj.rooms.get(key);
    };

    // Attach locations
    locations.forEach((loc) => {
      if (loc.location_type !== "room") return;
      if (safeZonesOnly && !loc.is_safe_zone) return;

      const { blockKey, floorKey, roomKey } = resolveBlockAndFloor(
        loc.location_id,
      );
      const blockObj = locById.get(Number(blockKey));
      const blockNode = ensureBlock(
        blockKey,
        blockObj ? blockObj.location_name : "School Block",
        blockObj ? elevationMap[blockObj.location_id] ?? 0 : null,
      );

      const floorObj =
        floorKey !== "direct" ? locById.get(Number(floorKey)) : null;
      const floorNode = ensureFloor(
        blockNode,
        floorKey,
        floorObj ? floorObj.location_name : "General Floor",
        floorObj ? elevationMap[floorObj.location_id] ?? 0 : null,
      );

      ensureRoom(floorNode, roomKey, loc);
    });

    // Attach filtered assets
    filteredAssets.forEach((asset) => {
      const locObj = asset.location_id
        ? locById.get(asset.location_id)
        : null;
      if (safeZonesOnly && !locObj?.is_safe_zone) return;

      if (!locObj) {
        const unassignedBlock = ensureBlock(
          UNASSIGNED_KEY,
          "Unassigned Location",
        );
        const unassignedFloor = ensureFloor(
          unassignedBlock,
          "direct",
          "No Room Assigned",
        );
        const unassignedRoom = ensureRoom(
          unassignedFloor,
          UNASSIGNED_KEY,
          null,
        );
        unassignedRoom.assets.push(asset);
        if (asset.is_movable === false) unassignedRoom.pipCount += 1;
        return;
      }

      const { blockKey, floorKey, roomKey } = resolveBlockAndFloor(
        locObj.location_id,
      );
      const blockObj = locById.get(Number(blockKey));
      const blockNode = ensureBlock(
        blockKey,
        blockObj ? blockObj.location_name : "School Block",
        blockObj ? elevationMap[blockObj.location_id] ?? 0 : null,
      );

      const floorObj =
        floorKey !== "direct" ? locById.get(Number(floorKey)) : null;
      const floorNode = ensureFloor(
        blockNode,
        floorKey,
        floorObj ? floorObj.location_name : "General Floor",
        floorObj ? elevationMap[floorObj.location_id] ?? 0 : null,
      );

      const roomNode = ensureRoom(floorNode, roomKey, locObj);
      roomNode.assets.push(asset);
      if (asset.is_movable === false) roomNode.pipCount += 1;
    });

    // Compute rollups & filter out empty rooms when searching/filtering
    const hasActiveQuery = Boolean(searchQuery.trim() || immovableOnly);
    const resultBlocks = [];

    blocks.forEach((blockNode) => {
      let blockAssets = 0;
      let blockPip = 0;
      const resultFloors = [];

      blockNode.floors.forEach((floorNode) => {
        let floorAssets = 0;
        let floorPip = 0;
        const resultRooms = [];

        floorNode.rooms.forEach((roomNode) => {
          if (hasActiveQuery && roomNode.assets.length === 0) return;
          floorAssets += roomNode.assets.length;
          floorPip += roomNode.pipCount;
          resultRooms.push(roomNode);
        });

        if (hasActiveQuery && resultRooms.length === 0) return;
        floorNode.assetCount = floorAssets;
        floorNode.pipCount = floorPip;
        floorNode.roomsList = resultRooms;
        blockAssets += floorAssets;
        blockPip += floorPip;
        resultFloors.push(floorNode);
      });

      if (hasActiveQuery && resultFloors.length === 0) return;
      blockNode.assetCount = blockAssets;
      blockNode.pipCount = blockPip;
      blockNode.floorsList = resultFloors;
      resultBlocks.push(blockNode);
    });

    return resultBlocks;
  }, [
    locations,
    filteredAssets,
    elevationMap,
    safeZonesOnly,
    searchQuery,
    immovableOnly,
  ]);

  const kpis = useMemo(() => {
    const totalAssets = assets.length;
    const totalPip = assets.filter((a) => a.is_movable === false).length;
    const safeRooms = locations.filter(
      (l) => l.is_safe_zone && l.location_type === "room",
    );
    const safeCapacityTotal = safeRooms.reduce(
      (sum, r) => sum + (Number(r.max_capacity) || 0),
      0,
    );

    return {
      totalAssets,
      totalPip,
      safeZoneCount: safeRooms.length,
      safeCapacityTotal,
    };
  }, [assets, locations]);

  const expandAll = () => {
    const blocks = {};
    const floors = {};
    const rooms = {};
    hierarchy.forEach((b) => {
      blocks[b.key] = true;
      b.floorsList.forEach((f) => {
        floors[`${b.key}:${f.key}`] = true;
        f.roomsList.forEach((r) => {
          rooms[`${b.key}:${f.key}:${r.key}`] = true;
        });
      });
    });
    setExpandedBlocks(blocks);
    setExpandedFloors(floors);
    setExpandedRooms(rooms);
  };

  const collapseAll = () => {
    setExpandedBlocks({});
    setExpandedFloors({});
    setExpandedRooms({});
  };

  if (loading) {
    return (
      <div className="p-8 text-center text-slate-500 animate-pulse font-medium">
        Loading room-level asset roster...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-800">
            Assets by Location
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Expand blocks, floors, and rooms to inspect asset distribution,
            safe-zone capacity, and Protect-in-Place items.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" onClick={expandAll}>
            Expand All
          </Button>
          <Button type="button" variant="secondary" onClick={collapseAll}>
            Collapse All
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Total Assets
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-1">
            {kpis.totalAssets}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Protect-in-Place
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-1">
            {kpis.totalPip}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Safe Zones
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-1">
            {kpis.safeZoneCount}
          </div>
        </Card>
        <Card className="p-4">
          <div className="text-xs font-semibold uppercase text-slate-500">
            Safe-Zone Capacity
          </div>
          <div className="text-2xl font-bold text-teal-700 mt-1">
            {kpis.safeCapacityTotal}
          </div>
        </Card>
      </div>

      {/* Filter Bar */}
      <Card className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search tag ID, asset name, or category..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-teal-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={safeZonesOnly}
              onChange={(e) => setSafeZonesOnly(e.target.checked)}
              className="rounded text-teal-600 focus:ring-teal-500"
            />
            Safe Zones Only
          </label>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 cursor-pointer">
            <input
              type="checkbox"
              checked={immovableOnly}
              onChange={(e) => setImmovableOnly(e.target.checked)}
              className="rounded text-teal-600 focus:ring-teal-500"
            />
            Protect-in-Place Only
          </label>
        </div>
      </Card>

      {error && (
        <div className="p-4 bg-red-50 border border-red-200 text-red-800 rounded-lg text-sm">
          {error}
        </div>
      )}

      {/* Collapsible Block > Floor > Room Roster */}
      <div className="space-y-4">
        {hierarchy.length === 0 ? (
          <Card className="p-8 text-center text-sm text-slate-500">
            No locations or assets match your current filters.
          </Card>
        ) : (
          hierarchy.map((block) => {
            const isBlockOpen = Boolean(expandedBlocks[block.key]);

            return (
              <Card key={block.key} className="p-0 overflow-hidden">
                <button
                  type="button"
                  onClick={() =>
                    setExpandedBlocks((prev) => ({
                      ...prev,
                      [block.key]: !prev[block.key],
                    }))
                  }
                  className="w-full px-5 py-3.5 bg-slate-50 hover:bg-slate-100/80 border-b border-slate-200 flex items-center justify-between gap-3 text-left transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    {isBlockOpen ? (
                      <ChevronDownIcon className="w-4 h-4 text-slate-500" />
                    ) : (
                      <ChevronRightIcon className="w-4 h-4 text-slate-500" />
                    )}
                    <BuildingOffice2Icon className="w-5 h-5 text-teal-700" />
                    <span className="font-bold text-slate-900">
                      {block.label}
                    </span>
                    {block.elevation !== null && (
                      <span className="text-xs font-mono text-slate-500">
                        Elev {block.elevation >= 0 ? "+" : ""}
                        {block.elevation}m
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {block.pipCount > 0 && (
                      <Badge variant="warning">{block.pipCount} PiP</Badge>
                    )}
                    <Badge variant="brand">{block.assetCount} assets</Badge>
                  </div>
                </button>

                {isBlockOpen && (
                  <div className="divide-y divide-slate-200">
                    {block.floorsList.map((floor) => {
                      const floorCompositeKey = `${block.key}:${floor.key}`;
                      const isFloorOpen = Boolean(
                        expandedFloors[floorCompositeKey],
                      );

                      return (
                        <div key={floorCompositeKey} className="bg-white">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedFloors((prev) => ({
                                ...prev,
                                [floorCompositeKey]: !prev[floorCompositeKey],
                              }))
                            }
                            className="w-full pl-9 pr-5 py-2.5 hover:bg-slate-50 flex items-center justify-between gap-3 text-left border-b border-slate-100"
                          >
                            <div className="flex items-center gap-2">
                              {isFloorOpen ? (
                                <ChevronDownIcon className="w-4 h-4 text-slate-400" />
                              ) : (
                                <ChevronRightIcon className="w-4 h-4 text-slate-400" />
                              )}
                              <span className="text-sm font-semibold text-slate-800">
                                {floor.label}
                              </span>
                              {floor.elevation !== null && (
                                <span className="text-xs font-mono text-slate-400">
                                  {floor.elevation >= 0 ? "+" : ""}
                                  {floor.elevation}m
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-xs text-slate-600">
                              {floor.pipCount > 0 && (
                                <span className="text-amber-700 font-semibold">
                                  {floor.pipCount} PiP
                                </span>
                              )}
                              <span>{floor.assetCount} assets</span>
                            </div>
                          </button>

                          {isFloorOpen && (
                            <div className="divide-y divide-slate-100">
                              {floor.roomsList.map((room) => {
                                const roomCompositeKey = `${block.key}:${floor.key}:${room.key}`;
                                const isRoomOpen = Boolean(
                                  expandedRooms[roomCompositeKey],
                                );

                                return (
                                  <div key={roomCompositeKey}>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedRooms((prev) => ({
                                          ...prev,
                                          [roomCompositeKey]:
                                            !prev[roomCompositeKey],
                                        }))
                                      }
                                      className="w-full pl-14 pr-5 py-2.5 hover:bg-teal-50/30 flex flex-wrap items-center justify-between gap-2 text-left"
                                    >
                                      <div className="flex items-center gap-2">
                                        {isRoomOpen ? (
                                          <ChevronDownIcon className="w-4 h-4 text-teal-700" />
                                        ) : (
                                          <ChevronRightIcon className="w-4 h-4 text-slate-400" />
                                        )}
                                        <span className="text-sm font-medium text-slate-900">
                                          {room.label}
                                        </span>
                                        {room.isSafeZone && (
                                          <Badge
                                            variant="success"
                                            icon={ShieldCheckIcon}
                                          >
                                            Safe Zone{" "}
                                            {room.maxCapacity != null
                                              ? `${room.assets.length}/${room.maxCapacity}`
                                              : ""}
                                          </Badge>
                                        )}
                                        {room.pipCount > 0 && (
                                          <Badge variant="warning">
                                            {room.pipCount} Protect-in-Place
                                          </Badge>
                                        )}
                                      </div>

                                      <span className="text-xs font-mono text-slate-500">
                                        {room.assets.length} item(s)
                                      </span>
                                    </button>

                                    {isRoomOpen && (
                                      <div className="pl-14 pr-5 pb-4 overflow-x-auto">
                                        {room.assets.length === 0 ? (
                                          <div className="py-3 text-xs text-slate-400 italic">
                                            No assets currently assigned to this
                                            room.
                                          </div>
                                        ) : (
                                          <table className="w-full text-left border-collapse border border-slate-200 rounded-lg overflow-hidden">
                                            <thead>
                                              <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase text-slate-500">
                                                <th className="py-2 px-3">
                                                  Tag ID
                                                </th>
                                                <th className="py-2 px-3">
                                                  Asset Name
                                                </th>
                                                <th className="py-2 px-3">
                                                  Category
                                                </th>
                                                <th className="py-2 px-3">
                                                  Status
                                                </th>
                                                <th className="py-2 px-3">
                                                  Mobility
                                                </th>
                                                <th className="py-2 px-3 text-right">
                                                  Action
                                                </th>
                                              </tr>
                                            </thead>
                                            <tbody className="divide-y divide-slate-100 text-xs">
                                              {room.assets.map((asset) => {
                                                const isImmovable =
                                                  asset.is_movable === false;
                                                return (
                                                  <tr
                                                    key={asset.asset_id}
                                                    className={
                                                      isImmovable
                                                        ? "bg-amber-50/40"
                                                        : "hover:bg-slate-50"
                                                    }
                                                  >
                                                    <td className="py-2.5 px-3 font-mono text-slate-600">
                                                      {asset.asset_id}
                                                    </td>
                                                    <td className="py-2.5 px-3 font-semibold text-slate-900">
                                                      {asset.asset_name}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-slate-600">
                                                      {asset.category || "—"}
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                      <Badge
                                                        variant={getStatusVariant(
                                                          asset.status,
                                                        )}
                                                      >
                                                        {asset.status}
                                                      </Badge>
                                                    </td>
                                                    <td className="py-2.5 px-3">
                                                      {isImmovable ? (
                                                        <div>
                                                          <Badge variant="warning">
                                                            Protect-in-Place
                                                          </Badge>
                                                          {asset.immovable_reason && (
                                                            <div className="text-[11px] text-amber-900 mt-0.5">
                                                              {
                                                                asset.immovable_reason
                                                              }
                                                            </div>
                                                          )}
                                                        </div>
                                                      ) : (
                                                        <span className="text-emerald-700 font-medium">
                                                          Movable
                                                        </span>
                                                      )}
                                                    </td>
                                                    <td className="py-2.5 px-3 text-right">
                                                      <button
                                                        type="button"
                                                        onClick={() =>
                                                          setEditingAsset(asset)
                                                        }
                                                        className="inline-flex items-center gap-1 text-teal-700 hover:text-teal-900 font-medium"
                                                      >
                                                        <PencilSquareIcon className="w-4 h-4" />
                                                        Edit
                                                      </button>
                                                    </td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })
        )}
      </div>

      {editingAsset && (
        <EditAssetModal
          schoolId={schoolId}
          asset={editingAsset}
          onClose={() => setEditingAsset(null)}
          refreshData={loadData}
        />
      )}
    </div>
  );
}