const INVENTORY_CACHE_PREFIX = "arus_sams_inventory_cache_";

export function getInventoryCacheKey(schoolId) {
  return `${INVENTORY_CACHE_PREFIX}${schoolId}`;
}

export function writeInventorySnapshot(schoolId, { assets = [], locations = [] }) {
  if (!schoolId || typeof window === "undefined") return null;
  try {
    const cachedAt = new Date().toISOString();
    window.localStorage.setItem(
      getInventoryCacheKey(schoolId),
      JSON.stringify({ assets, locations, cachedAt }),
    );
    return cachedAt;
  } catch {
    return null;
  }
}

export function readInventorySnapshot(schoolId) {
  if (!schoolId || typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getInventoryCacheKey(schoolId));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.assets)) return null;
    return {
      assets: parsed.assets,
      locations: Array.isArray(parsed.locations) ? parsed.locations : [],
      cachedAt: parsed.cachedAt || null,
    };
  } catch {
    return null;
  }
}

function createDraftOrderId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `draft-${crypto.randomUUID()}`;
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function computeRecursiveElevations(locations) {
  const byId = {};
  locations.forEach((loc) => {
    byId[loc.location_id] = loc;
  });

  const memo = {};
  const resolve = (locId, visited = new Set()) => {
    if (!locId || !byId[locId]) {
      return { elevation: 0, rootBlockId: null, isSafeZone: false };
    }
    if (memo[locId]) return memo[locId];
    if (visited.has(locId)) {
      const loc = byId[locId];
      return {
        elevation: Number(loc.elevation_offset) || 0,
        rootBlockId: loc.parent_location_id ?? loc.location_id,
        isSafeZone: Boolean(loc.is_safe_zone),
      };
    }

    const nextVisited = new Set(visited);
    nextVisited.add(locId);
    const loc = byId[locId];
    const offset = Number(loc.elevation_offset) || 0;

    if (!loc.parent_location_id) {
      const result = {
        elevation: offset,
        rootBlockId: loc.location_id,
        isSafeZone: Boolean(loc.is_safe_zone),
      };
      memo[locId] = result;
      return result;
    }

    const parent = resolve(loc.parent_location_id, nextVisited);
    const result = {
      elevation: parent.elevation + offset,
      rootBlockId: parent.rootBlockId ?? loc.parent_location_id,
      isSafeZone: Boolean(loc.is_safe_zone),
    };
    memo[locId] = result;
    return result;
  };

  locations.forEach((loc) => resolve(loc.location_id));
  return memo;
}

function buildSafeZonePool(locations, assets, elevationMap) {
  const roomSafeZones = locations
    .filter(
      (loc) => loc.is_safe_zone === true && loc.location_type === "room",
    )
    .map((loc) => {
      const info = elevationMap[loc.location_id] || {
        elevation: Number(loc.elevation_offset) || 0,
        rootBlockId: loc.parent_location_id ?? loc.location_id,
      };
      const currentAssetsCount = assets.filter(
        (a) => (a.location_id ?? a.current_location_id) === loc.location_id,
      ).length;
      const maxCap = Number(loc.max_capacity);
      const remainingCapacity = Number.isFinite(maxCap)
        ? Math.max(0, maxCap - currentAssetsCount)
        : Number.MAX_SAFE_INTEGER;

      return {
        location: loc,
        elevation: info.elevation,
        rootBlockId: info.rootBlockId,
        remainingCapacity,
      };
    });

  if (roomSafeZones.length > 0) return roomSafeZones;

  return locations
    .filter((loc) => loc.is_safe_zone === true)
    .map((loc) => {
      const info = elevationMap[loc.location_id] || {
        elevation: Number(loc.elevation_offset) || 0,
        rootBlockId: loc.parent_location_id ?? loc.location_id,
      };
      return {
        location: loc,
        elevation: info.elevation,
        rootBlockId: info.rootBlockId,
        remainingCapacity: Number.MAX_SAFE_INTEGER,
      };
    });
}

function pickSafeZoneForAsset(safeZones, fromBlockId) {
  if (safeZones.length === 0) return null;

  const withCapacity = safeZones.filter((sz) => sz.remainingCapacity > 0);
  const pool = withCapacity.length > 0 ? withCapacity : safeZones;

  pool.sort((a, b) => {
    const aSameBlock = a.rootBlockId === fromBlockId ? 1 : 0;
    const bSameBlock = b.rootBlockId === fromBlockId ? 1 : 0;
    if (bSameBlock !== aSameBlock) return bSameBlock - aSameBlock;
    if (b.elevation !== a.elevation) return b.elevation - a.elevation;
    return b.remainingCapacity - a.remainingCapacity;
  });

  const chosen = pool[0];
  if (chosen.remainingCapacity > 0 && chosen.remainingCapacity < Number.MAX_SAFE_INTEGER) {
    chosen.remainingCapacity -= 1;
  }
  return chosen.location;
}

export function generateOfflineEvacuationDraft(schoolId, snapshotOverride = null) {
  const snapshot = snapshotOverride || readInventorySnapshot(schoolId);
  if (!snapshot || snapshot.assets.length === 0) {
    return { orders: [], locationMap: {}, generatedAt: new Date().toISOString() };
  }

  const locationMap = {};
  snapshot.locations.forEach((loc) => {
    locationMap[loc.location_id] = loc;
  });

  const elevationMap = computeRecursiveElevations(snapshot.locations);
  const safeZonePool = buildSafeZonePool(
    snapshot.locations,
    snapshot.assets,
    elevationMap,
  );

  const candidates = snapshot.assets
    .filter((asset) => {
      if (asset.status !== "Active") return false;
      if (asset.is_movable === false) return false;
      if (asset.home_location_id != null) return false;

      const locId = asset.location_id ?? asset.current_location_id;
      const locInfo = locId ? elevationMap[locId] : null;
      return !(locInfo && locInfo.isSafeZone);
    })
    .map((asset) => {
      const locId = asset.location_id ?? asset.current_location_id;
      const fromLoc = locId ? locationMap[locId] || null : null;
      const locInfo = locId ? elevationMap[locId] : null;
      const roomElevation = locInfo ? locInfo.elevation : 0;
      const fromBlockId = locInfo ? locInfo.rootBlockId : null;
      const criticality = Number(asset.criticality_level ?? 3);
      const price = Math.max(0, Number(asset.acquisition_price) || 0);
      return { asset, fromLoc, fromBlockId, roomElevation, criticality, price };
    });

  if (candidates.length === 0) {
    return { orders: [], locationMap, generatedAt: new Date().toISOString() };
  }

  const elevations = candidates.map((c) => c.roomElevation);
  const minElev = Math.min(...elevations);
  const maxElev = Math.max(...elevations);
  const elevSpan = maxElev - minElev;
  const maxPrice = Math.max(0, ...candidates.map((c) => c.price));

  const scored = candidates.map((item) => {
    const elevRiskNorm =
      elevSpan === 0 ? 1.0 : (maxElev - item.roomElevation) / elevSpan;
    const critNorm = Math.min(Math.max(item.criticality / 5, 0), 1);
    const valueNorm = maxPrice === 0 ? 0 : item.price / maxPrice;
    const rawScore = 0.5 * elevRiskNorm + 0.3 * critNorm + 0.2 * valueNorm;
    const mcdaScore = Math.round(rawScore * 100 * 100) / 100;
    return { ...item, mcdaScore, rawScore };
  });

  scored.sort((a, b) => {
    if (b.rawScore !== a.rawScore) return b.rawScore - a.rawScore;
    if (a.roomElevation !== b.roomElevation) {
      return a.roomElevation - b.roomElevation;
    }
    if (b.criticality !== a.criticality) return b.criticality - a.criticality;
    return b.price - a.price;
  });

  const nowIso = new Date().toISOString();

  const orders = scored.map(({ asset, fromLoc, fromBlockId, mcdaScore }, idx) => {
    const targetLoc = pickSafeZoneForAsset(safeZonePool, fromBlockId);

    return {
      order_id: createDraftOrderId(),
      asset_id: asset.asset_id ?? asset.id,
      priority_rank: idx + 1,
      mcda_score: mcdaScore,
      status: "pending",
      handled_by_name: null,
      created_at: nowIso,
      updated_at: nowIso,
      is_offline_draft: true,
      assets: {
        asset_name: asset.asset_name,
        criticality_level: asset.criticality_level ?? 3,
        acquisition_price: asset.acquisition_price ?? null,
      },
      from_location: fromLoc
        ? {
            location_id: fromLoc.location_id,
            location_name: fromLoc.location_name,
            parent_location_id: fromLoc.parent_location_id ?? null,
          }
        : null,
      target_location: targetLoc
        ? {
            location_id: targetLoc.location_id,
            location_name: targetLoc.location_name,
            parent_location_id: targetLoc.parent_location_id ?? null,
          }
        : null,
    };
  });

  return { orders, locationMap, generatedAt: nowIso };
}