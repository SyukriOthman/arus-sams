import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Html5Qrcode, Html5QrcodeScannerState } from "html5-qrcode";
import { supabase } from "../../supabaseClient";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import {
  CheckCircleIcon,
  PaperAirplaneIcon,
  QrCodeIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

async function fetchMoveRequestData(schoolId, isSuperadmin) {
  let reqQuery = supabase
    .from("asset_move_requests")
    .select("*")
    .order("requested_at", { ascending: false });

  let staffQuery = supabase.from("staff").select("id, full_name, role");

  if (!isSuperadmin && schoolId) {
    reqQuery = reqQuery.eq("school_id", schoolId);
    staffQuery = staffQuery.eq("school_id", schoolId);
  }

  const [assetsRes, locsRes, reqsRes, staffRes] = await Promise.all([
    schoolId
      ? supabase
          .from("assets")
          .select("asset_id, asset_name, qr_code_id, location_id, status")
          .eq("school_id", schoolId)
          .order("asset_name", { ascending: true })
      : Promise.resolve({ data: [] }),
    schoolId
      ? supabase
          .from("locations")
          .select("location_id, location_name, parent_location_id")
          .eq("school_id", schoolId)
      : Promise.resolve({ data: [] }),
    reqQuery,
    staffQuery,
  ]);

  const nextStaffMap = {};
  (staffRes.data || []).forEach((s) => {
    nextStaffMap[s.id] = s.full_name;
  });

  return {
    assets: assetsRes.data || [],
    locations: locsRes.data || [],
    requests: reqsRes.data || [],
    staffMap: nextStaffMap,
  };
}

function QrScannerBox({ onDecoded, onClose, lastScannedCode }) {
  const containerId = "move-request-qr-reader";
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
        // Ignore if scanner already stopped or wasn't running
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
            const normalized = decodedText.trim();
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
            ? "Camera access requires HTTPS or localhost. Use Enter Asset Code instead."
            : err?.message ||
                "Could not start camera. Check browser permissions or use Enter Asset Code.",
        );
      }
    };

    const rafId = requestAnimationFrame(() => {
      startScanner();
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
          <QrCodeIcon className="w-5 h-5 text-teal-600" />
          <span>Continuous QR Scanner (Stays On)</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-full hover:bg-slate-200 text-slate-500"
          title="Stop camera"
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
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs font-semibold text-red-700">
          {errorMsg}
        </div>
      ) : (
        <div
          id={containerId}
          className="w-full max-w-sm mx-auto min-h-[240px] overflow-hidden rounded-lg bg-slate-900"
        />
      )}
    </div>
  );
}

function StagedMoveBatchPanel({
  title,
  items,
  locations,
  locationPaths,
  submitting,
  submitLabel,
  onChangeItem,
  onRemoveItem,
  onClearAll,
  onSubmitAll,
}) {
  if (items.length === 0) return null;

  return (
    <div className="p-5 rounded-2xl border border-emerald-200 bg-emerald-50/45 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-base font-bold text-slate-900">
          {title} ({items.length})
        </h3>
        <button
          type="button"
          onClick={onClearAll}
          className="text-xs font-semibold text-slate-500 hover:text-red-600 transition-colors"
        >
          Clear All
        </button>
      </div>

      <div className="space-y-2.5">
        {items.map((item, idx) => (
          <div
            key={item.asset.asset_id}
            className="px-4 py-3.5 rounded-xl bg-white border border-slate-200/90 flex flex-col lg:flex-row lg:items-center gap-3.5"
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wide text-slate-900 truncate">
                {item.asset.asset_name}
              </p>
              <p className="text-xs font-mono text-slate-500 mt-0.5 leading-snug">
                {item.asset.qr_code_id || item.asset.asset_id} · From:{" "}
                {locationPaths[item.asset.location_id] || "Unassigned"}
              </p>
            </div>

            <div className="w-full lg:w-60 shrink-0">
              <select
                value={item.toLocationId}
                onChange={(e) => onChangeItem(idx, "toLocationId", e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-700 bg-white focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              >
                <option value="">Target room...</option>
                {locations
                  .filter((l) => l.location_id !== item.asset.location_id)
                  .map((l) => (
                    <option key={l.location_id} value={l.location_id}>
                      {locationPaths[l.location_id] || l.location_name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="w-full lg:w-56 shrink-0">
              <input
                type="text"
                value={item.reason}
                onChange={(e) => onChangeItem(idx, "reason", e.target.value)}
                placeholder="Reason (optional)"
                className="w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-700 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => onRemoveItem(idx)}
              className="text-xs font-bold text-red-600 hover:text-red-700 shrink-0 self-end lg:self-center"
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div className="flex justify-end pt-1">
        <Button
          type="button"
          disabled={submitting}
          onClick={onSubmitAll}
          className="px-6 py-2.5 text-sm font-bold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
        >
          {submitting ? "Submitting..." : submitLabel}
        </Button>
      </div>
    </div>
  );
}

export default function AssetMoveRequests({ schoolId, userRole }) {
  const [assets, setAssets] = useState([]);
  const [locations, setLocations] = useState([]);
  const [requests, setRequests] = useState([]);
  const [staffMap, setStaffMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  // 3-way picker state
  const [pickerMode, setPickerMode] = useState("browse"); // "browse" | "code" | "scan"
  const [originLocationId, setOriginLocationId] = useState("");
  const [codeInput, setCodeInput] = useState("");
  const [lookupError, setLookupError] = useState("");
  const [lastScannedCode, setLastScannedCode] = useState("");

  // Separate batch queues per mode so each tab keeps the exact same card layout
  const [scannedMoves, setScannedMoves] = useState([]);
  const [codeMoves, setCodeMoves] = useState([]);
  const [browseMoves, setBrowseMoves] = useState([]);
  const [submittingBatch, setSubmittingBatch] = useState(false);

  // Queue filters & busy state
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState(null);

  const isSuperadmin = userRole === "superadmin";
  const isHeadmaster = userRole === "headmaster";
  const canExecute = userRole === "headmaster" || userRole === "asset_teacher";
  const canRequest =
    userRole === "standard_teacher" ||
    userRole === "asset_teacher" ||
    userRole === "headmaster";

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshRequests = useCallback(async () => {
    if (!schoolId && !isSuperadmin) return;
    setLoading(true);
    try {
      const res = await fetchMoveRequestData(schoolId, isSuperadmin);
      setAssets(res.assets);
      setLocations(res.locations);
      setRequests(res.requests);
      setStaffMap(res.staffMap);
    } finally {
      setLoading(false);
    }
  }, [schoolId, isSuperadmin]);

  useEffect(() => {
    if (!schoolId && !isSuperadmin) return;
    let ignore = false;

    fetchMoveRequestData(schoolId, isSuperadmin)
      .then((res) => {
        if (ignore) return;
        setAssets(res.assets);
        setLocations(res.locations);
        setRequests(res.requests);
        setStaffMap(res.staffMap);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    return () => {
      ignore = true;
    };
  }, [schoolId, isSuperadmin]);

  const locationPaths = useMemo(() => {
    const locMap = {};
    locations.forEach((l) => {
      locMap[l.location_id] = l;
    });
    const paths = {};
    locations.forEach((l) => {
      const parts = [];
      let cur = l;
      while (cur) {
        parts.unshift(cur.location_name);
        cur = cur.parent_location_id ? locMap[cur.parent_location_id] : null;
      }
      paths[l.location_id] = parts.join(" › ");
    });
    return paths;
  }, [locations]);

  const assetMap = useMemo(() => {
    const map = {};
    assets.forEach((a) => {
      map[a.asset_id] = a;
    });
    return map;
  }, [assets]);

  const eligibleAssets = useMemo(
    () => assets.filter((a) => !["Disposed", "Lost"].includes(a.status)),
    [assets],
  );

  const assetsInOrigin = useMemo(() => {
    if (!originLocationId) return [];
    const locId = parseInt(originLocationId, 10);
    return eligibleAssets.filter((a) => a.location_id === locId);
  }, [eligibleAssets, originLocationId]);

  const filteredRequests = useMemo(() => {
    if (statusFilter === "all") return requests;
    return requests.filter((r) => r.status === statusFilter);
  }, [requests, statusFilter]);

  const addToBatch = useCallback((setter, asset, noticePrefix) => {
    setter((prev) => {
      if (prev.some((item) => item.asset.asset_id === asset.asset_id)) {
        return prev;
      }
      return [...prev, { asset, toLocationId: "", reason: "" }];
    });
    if (noticePrefix) {
      showToast(`${noticePrefix} ${asset.asset_name} to batch.`);
    }
  }, [showToast]);

  const handleCodeLookup = useCallback(
    (rawCode) => {
      const q = (rawCode || "").trim().toLowerCase();
      if (!q) return;
      setLookupError("");

      const found = eligibleAssets.find(
        (a) =>
          (a.qr_code_id || "").toLowerCase() === q ||
          (a.asset_id || "").toLowerCase() === q,
      );

      if (!found) {
        setLookupError(`No eligible asset found matching "${rawCode.trim()}".`);
        return;
      }

      const codeLabel = found.qr_code_id || found.asset_id;
      setLastScannedCode(codeLabel);

      if (pickerMode === "scan") {
        addToBatch(setScannedMoves, found, "Added");
      } else {
        addToBatch(setCodeMoves, found, "Added");
        setCodeInput("");
      }
    },
    [eligibleAssets, pickerMode, addToBatch],
  );

  const submitBatch = async (items, clearFn) => {
    if (!canRequest || items.length === 0) return;

    const invalid = items.find(
      (m) => !m.toLocationId || Number(m.toLocationId) === m.asset.location_id,
    );
    if (invalid) {
      alert(
        `Select a different target room for ${invalid.asset.asset_name} before submitting.`,
      );
      return;
    }

    setSubmittingBatch(true);
    try {
      const {
        data: { user },
        error: authErr,
      } = await supabase.auth.getUser();
      if (authErr || !user) throw new Error("You must be signed in.");

      const rows = items.map((m) => ({
        school_id: schoolId,
        asset_id: m.asset.asset_id,
        from_location_id: m.asset.location_id ?? null,
        to_location_id: parseInt(m.toLocationId, 10),
        reason: m.reason.trim() || null,
        status: "pending",
        requested_by: user.id,
      }));

      const { error } = await supabase.from("asset_move_requests").insert(rows);
      if (error) throw error;

      const count = rows.length;
      clearFn();
      showToast(`Submitted ${count} move request(s) for Headmaster approval.`);
      await refreshRequests();
    } catch (err) {
      alert("Submit failed: " + err.message);
    } finally {
      setSubmittingBatch(false);
    }
  };

  const makeBatchHandlers = (setter) => ({
    onChangeItem: (idx, field, value) =>
      setter((prev) =>
        prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row)),
      ),
    onRemoveItem: (idx) =>
      setter((prev) => prev.filter((_, i) => i !== idx)),
    onClearAll: () => setter([]),
  });

  const scannedHandlers = makeBatchHandlers(setScannedMoves);
  const codeHandlers = makeBatchHandlers(setCodeMoves);
  const browseHandlers = makeBatchHandlers(setBrowseMoves);

  const handleReview = async (req, decision) => {
    if (!isHeadmaster || isSuperadmin) return;
    setBusyId(req.request_id);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error("Not authenticated.");

      let payload;
      if (decision === "approve") {
        payload = {
          status: "approved",
          approved_by: user.id,
          approved_at: new Date().toISOString(),
        };
      } else {
        const rejectionReason = window.prompt("Reason for rejection:");
        if (rejectionReason === null) return;
        payload = {
          status: "rejected",
          rejected_by: user.id,
          rejected_at: new Date().toISOString(),
          rejection_reason: rejectionReason.trim() || "Rejected by Headmaster",
        };
      }

      const { error } = await supabase
        .from("asset_move_requests")
        .update(payload)
        .eq("request_id", req.request_id);

      if (error) throw error;
      showToast(
        decision === "approve"
          ? "Request approved. Ready for Asset Teacher / Headmaster move."
          : "Request rejected.",
      );
      await refreshRequests();
    } catch (err) {
      alert("Review failed: " + err.message);
    } finally {
      setBusyId(null);
    }
  };

  const handleExecuteMove = async (req) => {
    if (!canExecute || isSuperadmin) return;
    setBusyId(req.request_id);
    try {
      const { error } = await supabase.rpc("execute_approved_asset_move", {
        p_request_id: req.request_id,
      });
      if (error) throw error;
      showToast(`Asset ${req.asset_id} moved and marked completed.`);
      await refreshRequests();
    } catch (err) {
      alert("Move execution failed: " + err.message);
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="p-8 text-slate-500 font-bold">
        Loading asset move requests...
      </div>
    );
  }

  return (
    <div className="fade-in space-y-6 relative">
      {toast && (
        <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-teal-600 text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircleIcon className="w-5 h-5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {canRequest && !isSuperadmin && (
        <Card className="p-6">
          <div className="flex items-center gap-2 mb-4">
            <PaperAirplaneIcon className="w-5 h-5 text-teal-600" />
            <h2 className="text-lg font-bold text-slate-800">
              Request Asset Move
            </h2>
          </div>

          <div className="flex gap-2 flex-wrap mb-4 border-b border-slate-200 pb-3">
            {[
              { id: "browse", label: "Browse by Original Location" },
              { id: "code", label: "Enter Asset Code" },
              { id: "scan", label: "Scan QR Code" },
            ].map((mode) => (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setPickerMode(mode.id);
                  setLookupError("");
                }}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                  pickerMode === mode.id
                    ? "bg-teal-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {mode.label}
              </button>
            ))}
          </div>

          <div className="space-y-4">
            {pickerMode === "browse" && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Original Location
                    </label>
                    <select
                      value={originLocationId}
                      onChange={(e) => setOriginLocationId(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                    >
                      <option value="">Select original room...</option>
                      {locations.map((l) => (
                        <option key={l.location_id} value={l.location_id}>
                          {locationPaths[l.location_id] || l.location_name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Add Asset from Room
                    </label>
                    <select
                      disabled={!originLocationId}
                      value=""
                      onChange={(e) => {
                        const found = assetsInOrigin.find(
                          (a) => String(a.asset_id) === e.target.value,
                        );
                        if (found) {
                          addToBatch(setBrowseMoves, found, "Added");
                        }
                      }}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white disabled:bg-slate-100"
                    >
                      <option value="">
                        {originLocationId
                          ? assetsInOrigin.length > 0
                            ? "Choose asset to add to batch..."
                            : "No eligible assets in this room"
                          : "Pick original location first"}
                      </option>
                      {assetsInOrigin.map((a) => (
                        <option key={a.asset_id} value={a.asset_id}>
                          {a.asset_name} ({a.qr_code_id || a.asset_id})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <StagedMoveBatchPanel
                  title="Selected Location Batch"
                  items={browseMoves}
                  locations={locations}
                  locationPaths={locationPaths}
                  submitting={submittingBatch}
                  submitLabel={`Submit All (${browseMoves.length})`}
                  {...browseHandlers}
                  onSubmitAll={() =>
                    submitBatch(browseMoves, () => setBrowseMoves([]))
                  }
                />
              </div>
            )}

            {pickerMode === "code" && (
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row gap-2 items-end">
                  <div className="flex-1 w-full">
                    <label className="block text-xs font-bold uppercase text-slate-600 mb-1">
                      Asset Code / QR ID
                    </label>
                    <input
                      type="text"
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleCodeLookup(codeInput);
                        }
                      }}
                      placeholder="e.g., YBA1346-00103 or AST-..."
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                    />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="px-4 py-2 text-sm"
                    onClick={() => handleCodeLookup(codeInput)}
                  >
                    Add to Batch
                  </Button>
                </div>

                <StagedMoveBatchPanel
                  title="Code Batch"
                  items={codeMoves}
                  locations={locations}
                  locationPaths={locationPaths}
                  submitting={submittingBatch}
                  submitLabel={`Submit All (${codeMoves.length})`}
                  {...codeHandlers}
                  onSubmitAll={() =>
                    submitBatch(codeMoves, () => setCodeMoves([]))
                  }
                />
              </div>
            )}

            {pickerMode === "scan" && (
              <div className="space-y-4">
                <QrScannerBox
                  onDecoded={handleCodeLookup}
                  onClose={() => setPickerMode("browse")}
                  lastScannedCode={lastScannedCode}
                />

                <StagedMoveBatchPanel
                  title="Scanned Batch"
                  items={scannedMoves}
                  locations={locations}
                  locationPaths={locationPaths}
                  submitting={submittingBatch}
                  submitLabel={`Submit All (${scannedMoves.length})`}
                  {...scannedHandlers}
                  onSubmitAll={() =>
                    submitBatch(scannedMoves, () => setScannedMoves([]))
                  }
                />
              </div>
            )}

            {lookupError && (
              <p className="text-xs font-semibold text-red-600">
                {lookupError}
              </p>
            )}
          </div>
        </Card>
      )}

      {/* Queue & Full Audit Trail */}
      <Card className="overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-800">
              {isSuperadmin
                ? "Cross-School Asset Move Log (Read-Only)"
                : "Move Requests & Approvals"}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Tracks requester, approver/rejector, and physical mover.
            </p>
          </div>

          <div className="flex gap-1.5 flex-wrap">
            {["all", "pending", "approved", "rejected", "completed"].map(
              (st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-full text-xs font-bold capitalize ${
                    statusFilter === st
                      ? "bg-slate-800 text-white"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {st}
                </button>
              ),
            )}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                  Asset
                </th>
                <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                  From → To
                </th>
                <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                  Reason
                </th>
                <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                  Audit Trail
                </th>
                <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                  Status
                </th>
                <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredRequests.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-5 py-10 text-center text-slate-500"
                  >
                    No move requests found.
                  </td>
                </tr>
              ) : (
                filteredRequests.map((req) => {
                  const busy = busyId === req.request_id;
                  const asset = assetMap[req.asset_id];
                  const variant =
                    req.status === "completed"
                      ? "success"
                      : req.status === "approved"
                        ? "brand"
                        : req.status === "rejected"
                          ? "danger"
                          : "warning";

                  return (
                    <tr key={req.request_id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono text-xs">
                        <div className="font-bold text-slate-900">
                          {asset?.asset_name || req.asset_id}
                        </div>
                        <div className="text-slate-400">{req.asset_id}</div>
                      </td>
                      <td className="px-5 py-3.5 text-slate-700">
                        {locationPaths[req.from_location_id] || "Unassigned"} →{" "}
                        <span className="font-semibold">
                          {locationPaths[req.to_location_id] || "Target"}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-slate-600 max-w-xs">
                        {req.reason || "—"}
                        {req.rejection_reason && (
                          <div className="text-xs text-red-600 mt-1">
                            Rejected: {req.rejection_reason}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5 text-xs text-slate-600 space-y-0.5">
                        <div>
                          Req: {staffMap[req.requested_by] || req.requested_by}
                        </div>
                        {req.approved_by && (
                          <div>
                            Appr: {staffMap[req.approved_by] || req.approved_by}
                          </div>
                        )}
                        {req.rejected_by && (
                          <div>
                            Rej: {staffMap[req.rejected_by] || req.rejected_by}
                          </div>
                        )}
                        {req.moved_by && (
                          <div>
                            Moved: {staffMap[req.moved_by] || req.moved_by}
                          </div>
                        )}
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={variant}>{req.status}</Badge>
                      </td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-2">
                        {!isSuperadmin &&
                          isHeadmaster &&
                          req.status === "pending" && (
                            <>
                              <Button
                                disabled={busy}
                                onClick={() => handleReview(req, "approve")}
                                className="px-3 py-1.5 text-xs"
                              >
                                Approve
                              </Button>
                              <Button
                                disabled={busy}
                                variant="secondary"
                                onClick={() => handleReview(req, "reject")}
                                className="px-3 py-1.5 text-xs"
                              >
                                Reject
                              </Button>
                            </>
                          )}
                        {!isSuperadmin &&
                          canExecute &&
                          req.status === "approved" && (
                            <Button
                              disabled={busy}
                              variant="danger"
                              onClick={() => handleExecuteMove(req)}
                              className="px-3 py-1.5 text-xs"
                            >
                              {busy ? "Moving..." : "Confirm Move"}
                            </Button>
                          )}
                        {(isSuperadmin ||
                          req.status === "completed" ||
                          req.status === "rejected" ||
                          (!isHeadmaster && req.status === "pending") ||
                          (!canExecute && req.status === "approved")) && (
                          <span className="text-xs text-slate-400 italic">
                            {isSuperadmin ? "Read-only" : "—"}
                          </span>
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
    </div>
  );
}