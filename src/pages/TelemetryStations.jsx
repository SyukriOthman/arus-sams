import { useState, useEffect, useMemo, useRef } from "react";
import { supabase } from "../supabaseClient";
import PageHeader from "../components/ui/PageHeader";
import Badge from "../components/ui/Badge";
import Card from "../components/ui/Card";
import SchoolFloodDashboard from "../features/telemetry/SchoolFloodDashboard";
import { getStationColor } from "../features/telemetry/stationColors";
import { ChartBarIcon, InformationCircleIcon } from "@heroicons/react/24/outline";

const TIMEFRAME_MS = {
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
};

const CHART_WIDTH = 800;
const CHART_HEIGHT = 300;
const CHART_PAD = { top: 24, right: 24, bottom: 40, left: 56 };

function getFallbackDangerLevel(stationName) {
  const name = (stationName || "").toLowerCase();
  if (name.includes("batu kawa")) return 4.2;
  if (name.includes("desa wira")) return 3.5;
  if (name.includes("batu kitang")) return 5.0;
  return null;
}

function getShortStationName(stationName) {
  return (stationName || "Station").replace(/\s+Telemetry$/i, "").trim();
}

function formatAxisTime(ms, timeframe) {
  const date = new Date(ms);
  if (timeframe === "7d") {
    return date.toLocaleDateString("en-MY", {
      day: "numeric",
      month: "short",
    });
  }
  return date.toLocaleTimeString("en-MY", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatTooltipTimestamp(ms) {
  return new Date(ms).toLocaleString("en-MY", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatDangerDelta(level, dangerLevel) {
  if (!Number.isFinite(level) || !Number.isFinite(dangerLevel)) {
    return "Threshold unavailable";
  }
  const diff = level - dangerLevel;
  if (Math.abs(diff) < 0.005) return "At danger threshold";
  if (diff > 0) return `+${diff.toFixed(2)} m above danger`;
  return `${Math.abs(diff).toFixed(2)} m below danger`;
}

async function fetchWaterLevelHistory(schoolId, timeframe) {
  if (!schoolId) {
    return { stations: [], readings: [], windowStartMs: 0, windowEndMs: 0 };
  }

  const nowMs = Date.now();
  const windowStartMs = nowMs - (TIMEFRAME_MS[timeframe] || TIMEFRAME_MS["24h"]);
  const cutoffIso = new Date(windowStartMs).toISOString();

  const { data: mappings, error: mapError } = await supabase
    .from("school_station")
    .select(`priority, stations (station_id, station_name, danger_level)`)
    .eq("school_id", schoolId)
    .order("priority", { ascending: true });

  if (mapError) throw mapError;

  const stations = (mappings || [])
    .filter((m) => m.stations?.station_id)
    .map((mapping) => {
      const station = mapping.stations;
      const parsedDanger = Number(station.danger_level);
      const dangerLevel = Number.isFinite(parsedDanger)
        ? parsedDanger
        : getFallbackDangerLevel(station.station_name);

      return {
        stationId: station.station_id,
        priority: mapping.priority,
        stationName: station.station_name,
        shortName: getShortStationName(station.station_name),
        dangerLevel,
      };
    });

  if (stations.length === 0) {
    return { stations: [], readings: [], windowStartMs, windowEndMs: nowMs };
  }

  const stationIds = stations.map((s) => s.stationId);
  const { data: rows, error: waterError } = await supabase
    .from("water_data")
    .select("station_id, water_level, status, recorded_at")
    .in("station_id", stationIds)
    .gte("recorded_at", cutoffIso)
    .order("recorded_at", { ascending: true });

  if (waterError) throw waterError;

  const readings = (rows || [])
    .map((row) => {
      const level = Number(row.water_level);
      const ts = Date.parse(row.recorded_at);
      if (!Number.isFinite(level) || !Number.isFinite(ts)) return null;
      return {
        stationId: row.station_id,
        waterLevel: level,
        status: row.status || "unknown",
        recordedAt: row.recorded_at,
        ts,
      };
    })
    .filter(Boolean);

  return { stations, readings, windowStartMs, windowEndMs: nowMs };
}

function WaterLevelHistoryCard({ schoolId }) {
  const [timeframe, setTimeframe] = useState("24h");
  const [selectedStationId, setSelectedStationId] = useState("all");
  const [history, setHistory] = useState({
    stations: [],
    readings: [],
    windowStartMs: 0,
    windowEndMs: 0,
  });
  const [loading, setLoading] = useState(Boolean(schoolId));
  const [error, setError] = useState(null);
  const [hoverInfo, setHoverInfo] = useState(null);
  const svgRef = useRef(null);

  useEffect(() => {
    if (!schoolId) return;
    let cancelled = false;

    async function loadHistory() {
      setLoading(true);
      setError(null);
      try {
        const result = await fetchWaterLevelHistory(schoolId, timeframe);
        if (!cancelled) {
          setHistory(result);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.message || "Failed to load water level history.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void loadHistory();

    const channel = supabase
      .channel(`telemetry-history-${schoolId}-${timeframe}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "water_data" },
        () => {
          void loadHistory();
        },
      )
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [schoolId, timeframe]);

  const stationsWithColor = useMemo(
    () =>
      history.stations.map((station) => ({
        ...station,
        color: getStationColor(station.priority).hex,
      })),
    [history.stations],
  );

  const activeStationId = useMemo(() => {
    if (selectedStationId === "all") return "all";
    const exists = stationsWithColor.some(
      (s) => s.stationId === selectedStationId,
    );
    return exists ? selectedStationId : "all";
  }, [stationsWithColor, selectedStationId]);

  const visibleStations = useMemo(
    () =>
      activeStationId === "all"
        ? stationsWithColor
        : stationsWithColor.filter((s) => s.stationId === activeStationId),
    [stationsWithColor, activeStationId],
  );

  const seriesByStation = useMemo(() => {
    const grouped = new Map();
    visibleStations.forEach((station) => {
      grouped.set(station.stationId, []);
    });
    history.readings.forEach((reading) => {
      if (grouped.has(reading.stationId)) {
        grouped.get(reading.stationId).push(reading);
      }
    });
    return visibleStations.map((station) => ({
      station,
      points: grouped.get(station.stationId) || [],
    }));
  }, [visibleStations, history.readings]);

  const visibleReadingCount = useMemo(
    () => seriesByStation.reduce((sum, s) => sum + s.points.length, 0),
    [seriesByStation],
  );

  const hasTrendLine = useMemo(
    () => seriesByStation.some((s) => s.points.length >= 2),
    [seriesByStation],
  );

  const isSingleStation =
    activeStationId !== "all" && visibleStations.length === 1;
  const singleStation = isSingleStation ? visibleStations[0] : null;

  const chartGeometry = useMemo(() => {
    if (!hasTrendLine) return null;

    const plotW = CHART_WIDTH - CHART_PAD.left - CHART_PAD.right;
    const plotH = CHART_HEIGHT - CHART_PAD.top - CHART_PAD.bottom;

    const allPoints = seriesByStation.flatMap((s) => s.points);
    const minTsData = Math.min(...allPoints.map((p) => p.ts));
    const maxTsData = Math.max(...allPoints.map((p) => p.ts));
    const minTs = minTsData;
    const maxTs = maxTsData > minTsData ? maxTsData : minTsData + 3600000;

    const levelValues = allPoints.map((p) => p.waterLevel);
    if (singleStation && Number.isFinite(singleStation.dangerLevel)) {
      levelValues.push(singleStation.dangerLevel);
    }

    const rawMin = Math.min(...levelValues);
    const rawMax = Math.max(...levelValues);
    const spread = Math.max(rawMax - rawMin, 0.5);
    const yMin = Math.max(0, Math.floor((rawMin - spread * 0.15) * 10) / 10);
    const yMax = Math.ceil((rawMax + spread * 0.15) * 10) / 10;
    const ySpan = Math.max(yMax - yMin, 0.5);

    const xScale = (ts) =>
      CHART_PAD.left + ((ts - minTs) / (maxTs - minTs)) * plotW;
    const yScale = (val) =>
      CHART_PAD.top + plotH - ((val - yMin) / ySpan) * plotH;

    const yTicks = Array.from({ length: 5 }, (_, i) => {
      const value = yMin + (ySpan * i) / 4;
      return { value, y: yScale(value) };
    });

    const xTicks = Array.from({ length: 5 }, (_, i) => {
      const ts = minTs + ((maxTs - minTs) * i) / 4;
      return { ts, x: xScale(ts), label: formatAxisTime(ts, timeframe) };
    });

    const mappedSeries = seriesByStation.map(({ station, points }) => {
      const coords = points.map((p) => ({
        ...p,
        x: xScale(p.ts),
        y: yScale(p.waterLevel),
      }));
      const linePath = coords
        .map((pt, idx) => `${idx === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
        .join(" ");
      const baselineY = CHART_PAD.top + plotH;
      const areaPath =
        coords.length >= 2
          ? `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${baselineY.toFixed(1)} L${coords[0].x.toFixed(1)},${baselineY.toFixed(1)} Z`
          : "";

      return { station, coords, linePath, areaPath };
    });

    const dangerY =
      singleStation && Number.isFinite(singleStation.dangerLevel)
        ? yScale(singleStation.dangerLevel)
        : null;

    return {
      plotW,
      plotH,
      yTicks,
      xTicks,
      mappedSeries,
      dangerY,
      minTs,
      maxTs,
    };
  }, [hasTrendLine, seriesByStation, singleStation, timeframe]);

  const handlePointerMove = (e) => {
    if (!chartGeometry || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    if (!rect.width) return;

    const svgX = ((e.clientX - rect.left) / rect.width) * CHART_WIDTH;
    const clampedX = Math.max(
      CHART_PAD.left,
      Math.min(CHART_WIDTH - CHART_PAD.right, svgX),
    );
    const targetTs =
      chartGeometry.minTs +
      ((clampedX - CHART_PAD.left) / chartGeometry.plotW) *
        (chartGeometry.maxTs - chartGeometry.minTs);

    let closest = null;
    chartGeometry.mappedSeries.forEach(({ station, coords }) => {
      coords.forEach((pt) => {
        const dist = Math.abs(pt.ts - targetTs);
        if (!closest || dist < closest.dist) {
          closest = { dist, ts: pt.ts, x: pt.x, primary: { station, pt } };
        }
      });
    });

    if (!closest) return;

    const snappedItems = [];
    chartGeometry.mappedSeries.forEach(({ station, coords }) => {
      if (coords.length === 0) return;
      let best = coords[0];
      let bestDist = Math.abs(best.ts - closest.ts);
      for (let i = 1; i < coords.length; i += 1) {
        const d = Math.abs(coords[i].ts - closest.ts);
        if (d < bestDist) {
          best = coords[i];
          bestDist = d;
        }
      }
      // In multi-station mode only show nearby points within a generous window
      const maxWindow = timeframe === "7d" ? 6 * 3600000 : 2 * 3600000;
      if (isSingleStation || bestDist <= maxWindow) {
        snappedItems.push({ station, pt: best });
      }
    });

    setHoverInfo({
      x: closest.x,
      xPct: (closest.x / CHART_WIDTH) * 100,
      ts: closest.ts,
      primaryStationId: closest.primary.station.stationId,
      items: snappedItems,
    });
  };

  return (
    <Card className="overflow-hidden border-slate-200 border-t-4 border-t-teal-600">
      <div className="px-5 sm:px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <ChartBarIcon className="w-5 h-5 text-teal-700 shrink-0" />
            <h2 className="text-base md:text-lg font-bold text-slate-800">
              Water Level History
            </h2>
          </div>
          <p className="text-xs text-slate-500 mt-0.5 tabular-nums-ops">
            {timeframe === "24h" ? "Last 24 hours" : "Last 7 days"}
            {visibleReadingCount > 0
              ? ` · ${visibleReadingCount} recorded ${visibleReadingCount === 1 ? "reading" : "readings"}`
              : " · Appended by iHYDRO scraper"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Station Switcher Pills */}
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setSelectedStationId("all");
                setHoverInfo(null);
              }}
              className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                activeStationId === "all"
                  ? "bg-teal-600 text-white shadow-xs"
                  : "text-slate-600 hover:bg-slate-200/70"
              }`}
            >
              All Stations
            </button>
            {stationsWithColor.map((station) => (
              <button
                key={station.stationId}
                type="button"
                onClick={() => {
                  setSelectedStationId(station.stationId);
                  setHoverInfo(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  activeStationId === station.stationId
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{
                    backgroundColor:
                      activeStationId === station.stationId
                        ? "#ffffff"
                        : station.color,
                  }}
                />
                {station.shortName}
              </button>
            ))}
          </div>

          {/* Timeframe Toggle */}
          <div className="inline-flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200 shrink-0">
            {["24h", "7d"].map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => {
                  setTimeframe(tf);
                  setHoverInfo(null);
                }}
                className={`px-3 py-1 rounded-md text-xs font-bold whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
                  timeframe === tf
                    ? "bg-teal-600 text-white shadow-xs"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {loading && history.stations.length === 0 ? (
          <div className="py-12 text-center text-sm text-slate-500 animate-pulse">
            Loading water level history...
          </div>
        ) : error ? (
          <div className="py-8 px-4 rounded-lg bg-red-50 border border-red-200 text-center text-sm text-red-700">
            {error}
          </div>
        ) : history.stations.length === 0 ? (
          <div className="py-10 text-center text-sm text-slate-500">
            No telemetry stations are mapped to this school yet.
          </div>
        ) : !hasTrendLine ? (
          <div className="py-10 px-4 rounded-lg bg-slate-50 border border-dashed border-slate-300 text-center space-y-3">
            <InformationCircleIcon className="w-7 h-7 text-slate-400 mx-auto" />
            <div className="space-y-1 max-w-lg mx-auto">
              <p className="text-sm font-bold text-slate-700">
                {visibleReadingCount === 0
                  ? `No readings recorded in the last ${timeframe === "24h" ? "24 hours" : "7 days"}`
                  : "Waiting for additional readings to plot a trend line"}
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Historical trend data will populate automatically as the iHYDRO
                scraper appends water-level readings to{" "}
                <span className="font-mono">water_data</span> over time.
              </p>
            </div>

            {visibleReadingCount > 0 && (
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {seriesByStation
                  .filter((s) => s.points.length > 0)
                  .map(({ station, points }) => {
                    const latest = points[points.length - 1];
                    return (
                      <div
                        key={station.stationId}
                        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-md bg-white border border-slate-200 text-xs"
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: station.color }}
                        />
                        <span className="font-semibold text-slate-700">
                          {station.shortName}:
                        </span>
                        <span className="font-bold tabular-nums-ops text-slate-900">
                          {latest.waterLevel.toFixed(2)} m
                        </span>
                        <span className="text-slate-500 tabular-nums-ops">
                          ({formatTooltipTimestamp(latest.ts)})
                        </span>
                      </div>
                    );
                  })}
              </div>
            )}

            {timeframe === "24h" && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setTimeframe("7d");
                    setHoverInfo(null);
                  }}
                  className="text-xs font-bold text-teal-700 hover:text-teal-900 underline underline-offset-2 cursor-pointer"
                >
                  Check 7d range instead
                </button>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="relative w-full">
              <svg
                ref={svgRef}
                viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
                className="w-full h-auto block select-none touch-none"
                role="img"
                aria-label={`Water level history chart for ${
                  isSingleStation ? singleStation.stationName : "all mapped stations"
                } over the last ${timeframe}`}
                onPointerMove={handlePointerMove}
                onPointerLeave={() => setHoverInfo(null)}
              >
                <defs>
                  {chartGeometry.mappedSeries.map(({ station }) => (
                    <linearGradient
                      key={station.stationId}
                      id={`water-area-priority-${station.priority}`}
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor={station.color}
                        stopOpacity={isSingleStation ? "0.24" : "0.12"}
                      />
                      <stop
                        offset="100%"
                        stopColor={station.color}
                        stopOpacity={isSingleStation ? "0.02" : "0"}
                      />
                    </linearGradient>
                  ))}
                </defs>

                {/* Horizontal Grid & Y-Axis Labels */}
                {chartGeometry.yTicks.map((tick, idx) => (
                  <g key={idx}>
                    <line
                      x1={CHART_PAD.left}
                      y1={tick.y}
                      x2={CHART_WIDTH - CHART_PAD.right}
                      y2={tick.y}
                      stroke="#e2e8f0"
                      strokeWidth="1"
                    />
                    <text
                      x={CHART_PAD.left - 10}
                      y={tick.y + 4}
                      textAnchor="end"
                      fill="#64748b"
                      fontSize="11"
                      fontFamily="DM Sans, system-ui, sans-serif"
                    >
                      {tick.value.toFixed(1)} m
                    </text>
                  </g>
                ))}

                {/* X-Axis Labels */}
                {chartGeometry.xTicks.map((tick, idx) => (
                  <text
                    key={idx}
                    x={tick.x}
                    y={CHART_HEIGHT - 12}
                    textAnchor={
                      idx === 0
                        ? "start"
                        : idx === chartGeometry.xTicks.length - 1
                          ? "end"
                          : "middle"
                    }
                    fill="#64748b"
                    fontSize="11"
                    fontFamily="DM Sans, system-ui, sans-serif"
                  >
                    {tick.label}
                  </text>
                ))}

                {/* Single-Station Danger Level Reference Line */}
                {isSingleStation &&
                  singleStation &&
                  chartGeometry.dangerY !== null && (
                    <g>
                      <line
                        x1={CHART_PAD.left}
                        y1={chartGeometry.dangerY}
                        x2={CHART_WIDTH - CHART_PAD.right}
                        y2={chartGeometry.dangerY}
                        stroke="#dc2626"
                        strokeWidth="1.5"
                        strokeDasharray="6 4"
                      />
                      <text
                        x={CHART_WIDTH - CHART_PAD.right}
                        y={Math.max(CHART_PAD.top + 10, chartGeometry.dangerY - 6)}
                        textAnchor="end"
                        fill="#b91c1c"
                        fontSize="11"
                        fontWeight="700"
                        fontFamily="DM Sans, system-ui, sans-serif"
                      >
                        Danger Level: {singleStation.dangerLevel.toFixed(1)} m
                      </text>
                    </g>
                  )}

                {/* Area Fill & Trend Lines */}
                {chartGeometry.mappedSeries.map(
                  ({ station, coords, linePath, areaPath }) => {
                    const isPrimaryHover =
                      !isSingleStation &&
                      hoverInfo?.primaryStationId === station.stationId;
                    return (
                      <g key={station.stationId}>
                        {areaPath && (
                          <path
                            d={areaPath}
                            fill={`url(#water-area-priority-${station.priority})`}
                          />
                        )}
                        {coords.length >= 2 && (
                          <path
                            d={linePath}
                            fill="none"
                            stroke={station.color}
                            strokeWidth={
                              isSingleStation
                                ? "2.5"
                                : isPrimaryHover
                                  ? "3.25"
                                  : "2.25"
                            }
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="transition-all duration-150"
                          />
                        )}
                        {coords.length === 1 && (
                          <circle
                            cx={coords[0].x}
                            cy={coords[0].y}
                            r="4"
                            fill={station.color}
                            stroke="#ffffff"
                            strokeWidth="1.5"
                          />
                        )}
                      </g>
                    );
                  },
                )}

                {/* Hover Crosshair & Highlighted Dots */}
                {hoverInfo && (
                  <g>
                    <line
                      x1={hoverInfo.x}
                      y1={CHART_PAD.top}
                      x2={hoverInfo.x}
                      y2={CHART_HEIGHT - CHART_PAD.bottom}
                      stroke="#94a3b8"
                      strokeWidth="1"
                      strokeDasharray="3 3"
                    />
                    {hoverInfo.items.map(({ station, pt }) => (
                      <circle
                        key={station.stationId}
                        cx={pt.x}
                        cy={pt.y}
                        r="5"
                        fill={station.color}
                        stroke="#ffffff"
                        strokeWidth="2"
                      />
                    ))}
                  </g>
                )}
              </svg>

              {/* Interactive Tooltip */}
              {hoverInfo && hoverInfo.items.length > 0 && (
                <div
                  className="pointer-events-none absolute top-2 z-10 min-w-[210px] max-w-[270px] rounded-lg border border-slate-200 bg-white/95 backdrop-blur-xs p-3 shadow-md text-xs"
                  style={{
                    left:
                      hoverInfo.xPct > 62
                        ? undefined
                        : `calc(${hoverInfo.xPct}% + 12px)`,
                    right:
                      hoverInfo.xPct > 62
                        ? `calc(${100 - hoverInfo.xPct}% + 12px)`
                        : undefined,
                  }}
                >
                  <p className="font-bold text-slate-700 border-b border-slate-100 pb-1.5 mb-2 tabular-nums-ops">
                    {formatTooltipTimestamp(hoverInfo.ts)}
                  </p>
                  <div className="space-y-2">
                    {hoverInfo.items.map(({ station, pt }) => (
                      <div key={station.stationId} className="space-y-0.5">
                        <div className="flex items-center justify-between gap-3">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800 truncate">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: station.color }}
                            />
                            {station.shortName}
                          </span>
                          <span className="font-bold tabular-nums-ops text-slate-900 shrink-0">
                            {pt.waterLevel.toFixed(2)} m
                          </span>
                        </div>
                        <p className="text-[11px] tabular-nums-ops text-slate-500 pl-4">
                          {formatDangerDelta(pt.waterLevel, station.dangerLevel)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Legend */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-slate-100 text-xs">
              {seriesByStation.map(({ station, points }) => {
                const latest = points[points.length - 1];
                return (
                  <div
                    key={station.stationId}
                    className="inline-flex items-center gap-2"
                  >
                    <span
                      className="w-3 h-1 rounded-full shrink-0"
                      style={{ backgroundColor: station.color }}
                    />
                    <span className="font-semibold text-slate-700">
                      {station.stationName}
                    </span>
                    <span className="text-slate-500 tabular-nums-ops">
                      {latest ? `${latest.waterLevel.toFixed(2)} m` : "No data"}
                      {Number.isFinite(station.dangerLevel)
                        ? ` · Danger ${station.dangerLevel.toFixed(1)} m`
                        : ""}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function TelemetryStations({ schoolId, userRole }) {
  return (
    <div className="max-w-6xl mx-auto space-y-6 fade-in">
      <PageHeader
        title="Telemetry Stations"
        badge={<Badge variant="brand">Live Telemetry</Badge>}
        subtitle="Live iHYDRO Sarawak river-level stations mapped to your school, with on-demand sync and evacuation confirmation."
      />
      <SchoolFloodDashboard schoolId={schoolId} userRole={userRole} />
      <WaterLevelHistoryCard schoolId={schoolId} />
    </div>
  );
}
