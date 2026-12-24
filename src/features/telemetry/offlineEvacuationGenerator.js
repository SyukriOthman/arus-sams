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
      return { elevation: 0, isSafeZone: false };
    }
    if (memo[locId]) return memo[locId];
    if (visited.has(locId)) {
      return {
        elevation: Number(byId[locId].elevation_offset) || 0,
        isSafeZone: Boolean(byId[locId].is_safe_zone),
      };
    }

    const nextVisited = new Set(visited);
    nextVisited.add(locId);
    const loc = byId[locId];
    const offset = Number(loc.elevation_offset) || 0;

    if (!loc.parent_location_id) {
      const result = {
        elevation: offset,
        isSafeZone: Boolean(loc.is_safe_zone),
      };
      memo[locId] = result;
      return result;
    }

    const parent = resolve(loc.parent_location_id, nextVisited);
    const result = {
      elevation: parent.elevation + offset,
      isSafeZone: Boolean(loc.is_safe_zone),
    };
    memo[locId] = result;
    return result;
  };

  locations.forEach((loc) => resolve(loc.location_id));
  return memo;
}

function pickDefaultSafeZone(locations) {
  const safeZones = locations.filter((loc) => loc.is_safe_zone === true);
  if (safeZones.length === 0) return null;
  const roomSafe = safeZones.find((loc) => loc.location_type === "room");
  return roomSafe || safeZones[0];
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
  const targetLoc = pickDefaultSafeZone(snapshot.locations);

  const candidates = snapshot.assets
    .filter((asset) => {
      const status = (asset.status || "").toUpperCase();
      if (!["ACTIVE", "OPERATIONAL"].includes(status)) return false;
      const locId = asset.location_id ?? asset.current_location_id;
      const locInfo = locId ? elevationMap[locId] : null;
      return !(locInfo && locInfo.isSafeZone);
    })
    .map((asset) => {
      const locId = asset.location_id ?? asset.current_location_id;
      const fromLoc = locId ? locationMap[locId] || null : null;
      const roomElevation =
        locId && elevationMap[locId] ? elevationMap[locId].elevation : 0;
      const criticality = Number(asset.criticality_level ?? 3);
      const price = Math.max(0, Number(asset.acquisition_price) || 0);
      return { asset, fromLoc, roomElevation, criticality, price };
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

  const orders = scored.map(({ asset, fromLoc, mcdaScore }, idx) => ({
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
  }));

  return { orders, locationMap, generatedAt: nowIso };
}