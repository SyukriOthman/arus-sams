import { useState, useEffect, useMemo, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import { insertLogHistory } from "../../hooks/useAssets";
import PageHeader from "../../components/ui/PageHeader";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import {
  ArchiveBoxXMarkIcon,
  ArrowPathIcon,
  ArrowUturnLeftIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  ClockIcon,
  ExclamationTriangleIcon,
  InformationCircleIcon,
  MagnifyingGlassIcon,
  PaperAirplaneIcon,
  PhotoIcon,
  TrashIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  buildDisposalRecommendationMap,
  buildActiveRecommendationMap,
  formatDisposalRecommendationDismissedLog,
} from "../../utils/disposalRecommendations";
import { notifyDisposalEvent } from "../../utils/disposalNotifications";

const DISPOSAL_BUCKET = "disposal-evidence";

const DISPOSAL_STATUSES = [
  "Disposal Approved",
  "Disposal Requested",
  "Disposed",
  "Disposal Rejected",
  "Rejected",
];

// Overrides unlayered global max-width: 240px in index.css so <colgroup> percentages hold
const CELL_UNLOCK = { maxWidth: "none" };

const renderSharedColGroup = () => (
  <colgroup>
    <col className="w-[22%]" />
    <col className="w-[15%]" />
    <col className="w-[15%]" />
    <col className="w-[26%]" />
    <col className="w-[22%]" />
  </colgroup>
);

async function compressImageFile(file, maxWidth = 1024, quality = 0.65) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      const scale = Math.min(1, maxWidth / img.width);
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error("Failed to compress image."));
            return;
          }
          const baseName = file.name.replace(/\.[^.]+$/, "") || "evidence";
          resolve(
            new File([blob], `${baseName}.jpg`, {
              type: "image/jpeg",
            }),
          );
        },
        "image/jpeg",
        quality,
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read selected image."));
    };

    img.src = objectUrl;
  });
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function sortByTimestampDesc(rows, primaryField) {
  return [...rows].sort((a, b) => {
    const timeA = new Date(
      a[primaryField] ||
        a.updated_at ||
        a.disposal_requested_at ||
        a.created_at ||
        0,
    ).getTime();
    const timeB = new Date(
      b[primaryField] ||
        b.updated_at ||
        b.disposal_requested_at ||
        b.created_at ||
        0,
    ).getTime();
    return timeB - timeA;
  });
}

async function fetchDisposalData(schoolId) {
  if (!schoolId) {
    return {
      assets: [],
      recommendedAssets: [],
      locations: [],
      recommendationMap: {},
      activeRecommendationMap: {},
    };
  }

  const [assetsRes, locationsRes] = await Promise.all([
    supabase
      .from("assets")
      .select("*")
      .eq("school_id", schoolId)
      .order("created_at", { ascending: false }),
    supabase
      .from("locations")
      .select("location_id, location_name, parent_location_id")
      .eq("school_id", schoolId),
  ]);

  const allAssets = assetsRes.data || [];
  const disposalAssets = allAssets.filter((a) =>
    DISPOSAL_STATUSES.includes(a.status),
  );
  let recommendationMap = {};
  let activeRecommendationMap = {};
  let recommendedAssets = [];
  const assetIds = allAssets.map((a) => a.asset_id);

  if (assetIds.length > 0) {
    const [inspectionsRes, logsRes] = await Promise.all([
      supabase
        .from("asset_inspection")
        .select(
          "asset_id, asset_condition, remarks, follow_up_action, inspector_name, image_url, verified_at",
        )
        .in("asset_id", assetIds)
        .in("asset_condition", ["Recommended for Disposal", "Good"])
        .order("verified_at", { ascending: false })
        .then(
          (res) => res,
          () => ({ data: [], error: null }),
        ),
      supabase
        .from("log_history")
        .select("asset_id, log_details, log_timestamp")
        .in("asset_id", assetIds)
        .or(
          "log_details.ilike.Disposal Recommendation%,log_details.ilike.Marked Repaired%",
        )
        .order("log_timestamp", { ascending: false })
        .then(
          (res) => res,
          () => ({ data: [], error: null }),
        ),
    ]);

    const inspections =
      !inspectionsRes.error && inspectionsRes.data ? inspectionsRes.data : [];
    const logs = !logsRes.error && logsRes.data ? logsRes.data : [];

    recommendationMap = buildDisposalRecommendationMap(inspections, logs);
    activeRecommendationMap = buildActiveRecommendationMap(
      allAssets,
      inspections,
      logs,
    );
    recommendedAssets = allAssets
      .filter((a) => Boolean(activeRecommendationMap[a.asset_id]))
      .sort((a, b) => {
        const timeA = new Date(
          activeRecommendationMap[a.asset_id]?.recordedAt || 0,
        ).getTime();
        const timeB = new Date(
          activeRecommendationMap[b.asset_id]?.recordedAt || 0,
        ).getTime();
        return timeB - timeA;
      });
  }

  return {
    assets: disposalAssets,
    recommendedAssets,
    locations: locationsRes.data || [],
    recommendationMap,
    activeRecommendationMap,
  };
}

export default function AssetDisposalView({
  schoolId,
  userRole,
  onDisposalsChanged,
}) {
  const [assets, setAssets] = useState([]);
  const [recommendedAssets, setRecommendedAssets] = useState([]);
  const [locations, setLocations] = useState([]);
  const [recommendationMap, setRecommendationMap] = useState({});
  const [activeRecommendationMap, setActiveRecommendationMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [toast, setToast] = useState(null);

  const [finalizeAsset, setFinalizeAsset] = useState(null);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeError, setFinalizeError] = useState("");
  const [detailsAsset, setDetailsAsset] = useState(null);

  const [requestModal, setRequestModal] = useState(null);
  const [requestRemarks, setRequestRemarks] = useState("");
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState("");
  const [requestError, setRequestError] = useState("");
  const [submittingRequest, setSubmittingRequest] = useState(false);
  const [returningAssetId, setReturningAssetId] = useState(null);

  const [dismissModalAsset, setDismissModalAsset] = useState(null);
  const [dismissReason, setDismissReason] = useState("");
  const [dismissError, setDismissError] = useState("");
  const [dismissingRecommendation, setDismissingRecommendation] =
    useState(false);

  const isHeadmaster = userRole === "headmaster";

  useEffect(() => {
    return () => {
      if (evidencePreviewUrl) {
        URL.revokeObjectURL(evidencePreviewUrl);
      }
    };
  }, [evidencePreviewUrl]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  }, []);

  const refreshData = useCallback(async () => {
    if (!schoolId) return;
    setLoading(true);
    try {
      const res = await fetchDisposalData(schoolId);
      setAssets(res.assets);
      setRecommendedAssets(res.recommendedAssets);
      setLocations(res.locations);
      setRecommendationMap(res.recommendationMap);
      setActiveRecommendationMap(res.activeRecommendationMap);
    } finally {
      setLoading(false);
    }
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId) {
      setLoading(false);
      return;
    }
    let ignore = false;

    async function loadDisposals() {
      try {
        const res = await fetchDisposalData(schoolId);
        if (ignore) return;
        setAssets(res.assets);
        setRecommendedAssets(res.recommendedAssets);
        setLocations(res.locations);
        setRecommendationMap(res.recommendationMap);
        setActiveRecommendationMap(res.activeRecommendationMap);
      } finally {
        if (!ignore) setLoading(false);
      }
    }

    loadDisposals();

    const channel = supabase
      .channel(`asset-disposal-${schoolId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
          filter: `school_id=eq.${schoolId}`,
        },
        () => {
          loadDisposals();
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
          loadDisposals();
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
          loadDisposals();
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      supabase.removeChannel(channel);
    };
  }, [schoolId]);

  const locationPaths = useMemo(() => {
    const locMap = {};
    locations.forEach((loc) => {
      locMap[loc.location_id] = loc;
    });
    const paths = {};
    locations.forEach((loc) => {
      const parts = [];
      let current = loc;
      while (current) {
        parts.unshift(current.location_name);
        current = current.parent_location_id
          ? locMap[current.parent_location_id]
          : null;
      }
      paths[loc.location_id] = parts.join(" › ");
    });
    return paths;
  }, [locations]);

  const locationNames = useMemo(() => {
    const names = {};
    locations.forEach((loc) => {
      names[loc.location_id] = loc.location_name;
    });
    return names;
  }, [locations]);

  const getShortLocation = (locId) =>
    locationNames[locId] ||
    locationPaths[locId]?.split(" › ").pop() ||
    "Unassigned";

  const matchingAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return assets;
    return assets.filter((asset) => {
      return (
        (asset.asset_name || "").toLowerCase().includes(q) ||
        (asset.qr_code_id || "").toLowerCase().includes(q) ||
        (asset.asset_id || "").toLowerCase().includes(q) ||
        (asset.disposal_remarks || "").toLowerCase().includes(q) ||
        (locationPaths[asset.location_id] || "").toLowerCase().includes(q)
      );
    });
  }, [assets, searchTerm, locationPaths]);

  const approvedAssets = useMemo(
    () =>
      sortByTimestampDesc(
        matchingAssets.filter((a) => a.status === "Disposal Approved"),
        "disposal_approved_at",
      ),
    [matchingAssets],
  );

  const requestedAssets = useMemo(
    () =>
      sortByTimestampDesc(
        matchingAssets.filter((a) => a.status === "Disposal Requested"),
        "disposal_requested_at",
      ),
    [matchingAssets],
  );

  const disposedAssets = useMemo(
    () =>
      sortByTimestampDesc(
        matchingAssets.filter((a) => a.status === "Disposed"),
        "disposed_at",
      ),
    [matchingAssets],
  );

  const rejectedAssets = useMemo(
    () =>
      sortByTimestampDesc(
        matchingAssets.filter(
          (a) => a.status === "Disposal Rejected" || a.status === "Rejected",
        ),
        "disposal_rejected_at",
      ),
    [matchingAssets],
  );

  const matchingRecommendedAssets = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return recommendedAssets;
    return recommendedAssets.filter((asset) => {
      const rec = activeRecommendationMap[asset.asset_id];
      return (
        (asset.asset_name || "").toLowerCase().includes(q) ||
        (asset.qr_code_id || "").toLowerCase().includes(q) ||
        (asset.asset_id || "").toLowerCase().includes(q) ||
        (rec?.note || "").toLowerCase().includes(q) ||
        (locationPaths[asset.location_id] || "").toLowerCase().includes(q)
      );
    });
  }, [recommendedAssets, activeRecommendationMap, searchTerm, locationPaths]);

  const resetRequestModalState = () => {
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
    }
    setRequestModal(null);
    setRequestRemarks("");
    setEvidenceFile(null);
    setEvidencePreviewUrl("");
    setRequestError("");
  };

  const openRequestModal = (asset, isResubmit = false) => {
    resetRequestModalState();
    setRequestModal({ asset, isResubmit });
  };

  const closeRequestModal = () => {
    if (submittingRequest) return;
    resetRequestModalState();
  };

  const openDismissModal = (asset) => {
    setDismissModalAsset(asset);
    setDismissReason("");
    setDismissError("");
  };

  const closeDismissModal = () => {
    if (dismissingRecommendation) return;
    setDismissModalAsset(null);
    setDismissReason("");
    setDismissError("");
  };

  const handleConfirmDismissRecommendation = async (e) => {
    e.preventDefault();
    if (!dismissModalAsset || !isHeadmaster) return;

    setDismissingRecommendation(true);
    setDismissError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      await insertLogHistory(supabase, {
        assetId: dismissModalAsset.asset_id,
        staffId: user?.id || null,
        logDetails: formatDisposalRecommendationDismissedLog(dismissReason),
      });

      void notifyDisposalEvent({
        event: "disposal_suggestion_decided",
        assetId: dismissModalAsset.asset_id,
        decision: "Dismissed",
        note: dismissReason.trim(),
      });

      const name = dismissModalAsset.asset_name || dismissModalAsset.asset_id;
      setDismissModalAsset(null);
      setDismissReason("");
      showToast(`Dismissed disposal recommendation for ${name}.`);
      await refreshData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      setDismissError(
        err.message || "Failed to dismiss disposal recommendation.",
      );
    } finally {
      setDismissingRecommendation(false);
    }
  };

  const handleEvidenceFileChange = (e) => {
    const file = e.target.files?.[0] || null;
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
    }

    if (!file) {
      setEvidenceFile(null);
      setEvidencePreviewUrl("");
      return;
    }

    if (!file.type.startsWith("image/")) {
      setRequestError("Please select a valid image file (JPG, PNG, or WEBP).");
      setEvidenceFile(null);
      setEvidencePreviewUrl("");
      return;
    }

    setRequestError("");
    setEvidenceFile(file);
    setEvidencePreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmitRequestModal = async (e) => {
    e.preventDefault();
    if (!requestModal?.asset || !isHeadmaster) return;

    const targetAsset = requestModal.asset;
    const isResubmit = Boolean(requestModal.isResubmit);
    const trimmedRemarks = requestRemarks.trim();
    if (!trimmedRemarks) {
      setRequestError("Justification comment is required for disposal.");
      return;
    }
    if (!evidenceFile) {
      setRequestError(
        "An evidence photo is required to justify the disposal request.",
      );
      return;
    }

    setSubmittingRequest(true);
    setRequestError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const compressedFile = await compressImageFile(evidenceFile, 1024, 0.65);
      const filePath = `${schoolId || "school"}/${targetAsset.asset_id}-${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from(DISPOSAL_BUCKET)
        .upload(filePath, compressedFile, {
          cacheControl: "3600",
          contentType: "image/jpeg",
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Photo upload failed: ${uploadError.message}`);
      }

      const {
        data: { publicUrl },
      } = supabase.storage.from(DISPOSAL_BUCKET).getPublicUrl(filePath);

      const { error } = await supabase
        .from("assets")
        .update({
          status: "Disposal Requested",
          disposal_requested_by: user?.id || null,
          disposal_requested_at: new Date().toISOString(),
          disposal_approved_by: null,
          disposal_approved_at: null,
          disposal_remarks: trimmedRemarks,
          disposal_evidence_url: publicUrl,
        })
        .eq("asset_id", targetAsset.asset_id);

      if (error) throw error;

      const name = targetAsset.asset_name || targetAsset.asset_id;
      if (!isResubmit) {
        void notifyDisposalEvent({
          event: "disposal_suggestion_decided",
          assetId: targetAsset.asset_id,
          decision: "Submitted to Ministry",
          note: trimmedRemarks,
        });
      }
      resetRequestModalState();
      showToast(
        isResubmit
          ? `Updated disposal request submitted to Ministry for ${name}.`
          : `Disposal request submitted to Ministry for ${name}.`,
      );
      await refreshData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      setRequestError(
        err.message || "Failed to submit disposal request.",
      );
    } finally {
      setSubmittingRequest(false);
    }
  };

  const handleReturnToOperational = async (asset) => {
    if (!asset || !isHeadmaster || returningAssetId) return;

    const name = asset.asset_name || asset.asset_id;
    const confirmed = window.confirm(
      `Return "${name}" to Operational status and clear its disposal request details?`,
    );
    if (!confirmed) return;

    setReturningAssetId(asset.asset_id);
    try {
      const { error } = await supabase
        .from("assets")
        .update({
          status: "Active",
          disposal_requested_by: null,
          disposal_requested_at: null,
          disposal_approved_by: null,
          disposal_approved_at: null,
          disposal_evidence_url: null,
          disposal_remarks: null,
        })
        .eq("asset_id", asset.asset_id);

      if (error) throw error;

      showToast(`${name} returned to Operational status.`);
      await refreshData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      window.alert(
        err.message || "Failed to return asset to Operational status.",
      );
    } finally {
      setReturningAssetId(null);
    }
  };

  const openFinalizeModal = (asset) => {
    setFinalizeError("");
    setFinalizeAsset(asset);
  };

  const closeFinalizeModal = () => {
    if (finalizing) return;
    setFinalizeAsset(null);
    setFinalizeError("");
  };

  const handleConfirmFinalize = async (e) => {
    e.preventDefault();
    if (!finalizeAsset || !isHeadmaster) return;

    if (finalizeAsset.status !== "Disposal Approved") {
      setFinalizeError(
        "This asset must be approved by the Ministry before disposal.",
      );
      return;
    }

    setFinalizing(true);
    setFinalizeError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const { error } = await supabase
        .from("assets")
        .update({
          status: "Disposed",
          disposed_by: user?.id || null,
          disposed_at: new Date().toISOString(),
        })
        .eq("asset_id", finalizeAsset.asset_id)
        .eq("status", "Disposal Approved");

      if (error) throw error;

      const name = finalizeAsset.asset_name || finalizeAsset.asset_id;
      setFinalizeAsset(null);
      showToast(`${name} marked as permanently Disposed.`);
      await refreshData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      setFinalizeError(err.message || "Failed to finalize disposal.");
    } finally {
      setFinalizing(false);
    }
  };

  const renderEvidencePreview = (asset, label = "View evidence") => {
    if (!asset.disposal_evidence_url) {
      return (
        <span className="inline-flex items-center gap-1 text-xs text-slate-500 italic">
          <PhotoIcon className="w-3.5 h-3.5 shrink-0" />
          No photo
        </span>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setDetailsAsset(asset)}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:text-emerald-900 hover:underline cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
        title="Inspect disposal remarks and evidence photo"
      >
        <PhotoIcon className="w-4 h-4 shrink-0" />
        <span className="whitespace-nowrap">{label}</span>
      </button>
    );
  };

  if (loading) {
    return (
      <div className="text-slate-500 font-bold p-8">
        Loading disposal records...
      </div>
    );
  }

  return (
    <div className="fade-in w-full space-y-6 relative">
      {toast && (
        <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-teal-600 text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircleIcon className="w-5 h-5 shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      <PageHeader
        className="mb-0"
        title="Asset Disposal"
        subtitle="Finalize Ministry-approved write-offs, monitor pending submissions, and review disposal history."
        actions={
          <Button variant="secondary" size="sm" onClick={refreshData}>
            <ArrowPathIcon className="w-4 h-4" />
            Refresh
          </Button>
        }
      />

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search asset, QR code, location, or remarks..."
            aria-label="Search disposal records"
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 placeholder:text-slate-400 focus-visible:ring-2 focus-visible:ring-teal-600/30 focus-visible:border-teal-600 outline-none transition-colors"
          />
        </div>
        {searchTerm.trim() && (
          <button
            type="button"
            onClick={() => setSearchTerm("")}
            className="text-xs font-semibold text-teal-700 hover:text-teal-900 self-start sm:self-auto cursor-pointer"
          >
            Clear search
          </button>
        )}
      </div>

      {/* SECTION 0: RECOMMENDED BY TEACHER (HEADMASTER INBOX) */}
      {isHeadmaster && matchingRecommendedAssets.length > 0 && (
        <Card className="overflow-hidden border-amber-200 border-t-4 border-t-amber-500">
          <div className="px-5 py-4 sm:px-6 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base md:text-lg font-bold text-slate-800">
                Recommended by Teacher
              </h2>
              <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-amber-500 text-slate-950">
                {matchingRecommendedAssets.length}
              </span>
            </div>
            <span className="text-xs font-medium text-slate-500">
              Review staff note &amp; proof before submitting to Ministry
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="table-fixed w-full min-w-[920px] divide-y divide-slate-200 text-sm">
              {renderSharedColGroup()}
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                        Asset
                      </th>
                      <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                        Location
                      </th>
                      <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                        Recommended At
                      </th>
                      <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                        Recommendation &amp; Proof
                      </th>
                      <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white">
                    {matchingRecommendedAssets.map((asset) => {
                      const rec = activeRecommendationMap[asset.asset_id];
                      const proofUrl = rec?.proofUrl || asset.image_url || null;
                      return (
                        <tr key={asset.asset_id} className="hover:bg-slate-50">
                          <td
                            className="px-5 py-3.5 align-top"
                            style={CELL_UNLOCK}
                          >
                            <div className="font-bold text-slate-900 text-sm">
                              {asset.asset_name}
                            </div>
                            <div className="font-mono text-xs text-slate-500">
                              {asset.qr_code_id || asset.asset_id}
                            </div>
                            <div className="mt-1">
                              <Badge
                                variant={
                                  asset.status === "Active"
                                    ? "success"
                                    : "warning"
                                }
                              >
                                {asset.status || "Unknown"}
                              </Badge>
                            </div>
                          </td>
                          <td
                            className="px-5 py-3.5 text-slate-700 align-top"
                            style={CELL_UNLOCK}
                          >
                            <span title={locationPaths[asset.location_id]}>
                              {getShortLocation(asset.location_id)}
                            </span>
                          </td>
                          <td
                            className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600 tabular-nums-ops align-top space-y-0.5"
                            style={CELL_UNLOCK}
                          >
                            <div>{formatDate(rec?.recordedAt)}</div>
                            <div className="text-[11px] text-slate-500 whitespace-normal">
                              {rec?.source || "Staff Note"}
                              {rec?.author ? ` · ${rec.author}` : ""}
                            </div>
                          </td>
                          <td
                            className="px-5 py-3.5 text-slate-600 space-y-2 align-top"
                            style={CELL_UNLOCK}
                          >
                            <span className="block whitespace-normal leading-snug text-xs text-amber-900">
                              {rec?.note || "Recommended for disposal."}
                            </span>
                            {proofUrl ? (
                              <a
                                href={proofUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700 hover:text-emerald-900 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
                              >
                                <PhotoIcon className="w-4 h-4 shrink-0" />
                                <span className="whitespace-nowrap">
                                  View proof
                                </span>
                              </a>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-xs text-slate-500 italic">
                                <PhotoIcon className="w-3.5 h-3.5 shrink-0" />
                                No photo
                              </span>
                            )}
                          </td>
                          <td
                            className="px-5 py-3.5 text-right whitespace-nowrap align-top"
                            style={CELL_UNLOCK}
                          >
                            <div className="flex items-center justify-end gap-1.5 whitespace-nowrap">
                              <Button
                                type="button"
                                variant="cancel"
                                size="sm"
                                className="h-8 px-2.5 text-red-600 border-red-300 hover:bg-red-50 hover:border-red-400 whitespace-nowrap shrink-0"
                                onClick={() => openRequestModal(asset, false)}
                              >
                                <PaperAirplaneIcon className="w-4 h-4 shrink-0" />
                                <span>Request Disposal</span>
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                className="h-8 px-2.5 whitespace-nowrap shrink-0"
                                title="Dismiss teacher recommendation"
                                onClick={() => openDismissModal(asset)}
                              >
                                Dismiss
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
        </Card>
      )}

      {/* SECTION 1: APPROVED */}
      <Card
        className={`overflow-hidden ${
          approvedAssets.length > 0
            ? "border-emerald-200 border-t-4 border-t-emerald-600"
            : ""
        }`}
      >
        <div className="px-5 py-4 sm:px-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-lg font-bold text-slate-800">
              Approved
            </h2>
            {approvedAssets.length > 0 && (
              <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-emerald-600 text-white">
                {approvedAssets.length}
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-slate-500">
            Ministry-approved — confirm physical write-off
          </span>
        </div>

        {approvedAssets.length === 0 ? (
          <div className="py-10 px-4 text-center bg-slate-50/70">
            <CheckCircleIcon className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">
              No disposals awaiting finalization
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {searchTerm.trim()
                ? "No Ministry-approved disposals match your search."
                : "Assets approved by the Ministry for write-off will appear here."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-fixed w-full min-w-[920px] divide-y divide-slate-200 text-sm">
              {renderSharedColGroup()}
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Asset
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Location
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Approved At
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Remarks &amp; Evidence
                  </th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {approvedAssets.map((asset) => (
                  <tr key={asset.asset_id} className="hover:bg-slate-50">
                    <td
                      className="px-5 py-3.5 align-top"
                      style={CELL_UNLOCK}
                    >
                      <div className="font-bold text-slate-900 text-sm">
                        {asset.asset_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {asset.qr_code_id || asset.asset_id}
                      </div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-700 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span title={locationPaths[asset.location_id]}>
                        {getShortLocation(asset.location_id)}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600 tabular-nums-ops align-top"
                      style={CELL_UNLOCK}
                    >
                      {formatDate(asset.disposal_approved_at)}
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-600 space-y-2 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span className="block whitespace-normal leading-snug text-xs text-slate-700">
                        {asset.disposal_remarks || "No remarks recorded."}
                      </span>
                      <div>{renderEvidencePreview(asset)}</div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-right whitespace-nowrap align-top"
                      style={CELL_UNLOCK}
                    >
                      {isHeadmaster ? (
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => openFinalizeModal(asset)}
                        >
                          <ArchiveBoxXMarkIcon className="w-4 h-4 shrink-0" />
                          <span>Dispose Asset</span>
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-500 italic">
                          Headmaster only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* SECTION 2: REQUEST */}
      <Card className="overflow-hidden border-amber-200 border-t-4 border-t-amber-400">
        <div className="px-5 py-4 sm:px-6 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-base md:text-lg font-bold text-slate-800">
              Request
            </h2>
            {requestedAssets.length > 0 && (
              <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-amber-500 text-slate-950">
                {requestedAssets.length}
              </span>
            )}
          </div>
          <span className="text-xs font-medium text-slate-500">
            Awaiting Ministry review — read-only
          </span>
        </div>

        {requestedAssets.length === 0 ? (
          <div className="py-10 px-4 text-center bg-slate-50/50">
            <ClockIcon className="w-10 h-10 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">
              No requests pending Ministry review
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {searchTerm.trim()
                ? "No pending disposal requests match your search."
                : "Submitted disposal requests awaiting Ministry approval will appear here."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-fixed w-full min-w-[920px] divide-y divide-slate-200 text-sm">
              {renderSharedColGroup()}
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Asset
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Location
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Requested At
                  </th>
                  <th
                    colSpan={2}
                    className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase"
                  >
                    Remarks &amp; Evidence
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {requestedAssets.map((asset) => (
                  <tr key={asset.asset_id} className="hover:bg-slate-50">
                    <td
                      className="px-5 py-3.5 align-top"
                      style={CELL_UNLOCK}
                    >
                      <div className="font-bold text-slate-900 text-sm">
                        {asset.asset_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {asset.qr_code_id || asset.asset_id}
                      </div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-700 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span title={locationPaths[asset.location_id]}>
                        {getShortLocation(asset.location_id)}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600 tabular-nums-ops align-top"
                      style={CELL_UNLOCK}
                    >
                      {formatDate(asset.disposal_requested_at)}
                    </td>
                    <td
                      colSpan={2}
                      className="px-5 py-3.5 text-slate-600 align-top whitespace-normal leading-snug"
                    >
                      <span className="block whitespace-normal leading-snug text-xs text-slate-700 mb-2">
                        {asset.disposal_remarks || "No remarks recorded."}
                      </span>
                      {recommendationMap[asset.asset_id] && (
                        <p className="text-[11px] leading-snug text-amber-800 mb-2">
                          <span className="font-semibold">Staff Rec.:</span>{" "}
                          {recommendationMap[asset.asset_id].note}
                        </p>
                      )}
                      <div>{renderEvidencePreview(asset)}</div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* SECTION 3: REJECTED BY MINISTRY (SHOWN ONLY WHEN REJECTED RECORDS EXIST) */}
      {rejectedAssets.length > 0 && (
        <Card className="overflow-hidden border-rose-200 border-t-4 border-t-rose-500">
          <div className="px-5 py-4 sm:px-6 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <h2 className="text-base md:text-lg font-bold text-slate-800">
                Rejected by Ministry
              </h2>
              <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-rose-600 text-white">
                {rejectedAssets.length}
              </span>
            </div>
            <span className="text-xs font-medium text-slate-500">
              Update justification and evidence to resubmit
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="table-fixed w-full min-w-[920px] divide-y divide-slate-200 text-sm">
              {renderSharedColGroup()}
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Asset
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Location
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Rejected At
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Rejection Notes &amp; Evidence
                  </th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {rejectedAssets.map((asset) => (
                  <tr key={asset.asset_id} className="hover:bg-slate-50">
                    <td
                      className="px-5 py-3.5 align-top"
                      style={CELL_UNLOCK}
                    >
                      <div className="font-bold text-slate-900 text-sm">
                        {asset.asset_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {asset.qr_code_id || asset.asset_id}
                      </div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-700 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span title={locationPaths[asset.location_id]}>
                        {getShortLocation(asset.location_id)}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3.5 whitespace-nowrap text-xs text-slate-600 tabular-nums-ops align-top"
                      style={CELL_UNLOCK}
                    >
                      {formatDate(
                        asset.disposal_rejected_at ||
                          asset.updated_at ||
                          asset.disposal_requested_at,
                      )}
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-600 space-y-2 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span className="block whitespace-normal leading-snug text-xs text-red-700">
                        {asset.disposal_remarks ||
                          "No rejection notes recorded."}
                      </span>
                      {recommendationMap[asset.asset_id] && (
                        <p className="text-[11px] leading-snug text-amber-800">
                          <span className="font-semibold">Staff Rec.:</span>{" "}
                          {recommendationMap[asset.asset_id].note}
                        </p>
                      )}
                      <div>{renderEvidencePreview(asset)}</div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-right whitespace-nowrap align-top"
                      style={CELL_UNLOCK}
                    >
                      {isHeadmaster ? (
                        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
                          <Button
                            variant="cancel"
                            size="sm"
                            className="h-8 px-2.5 text-red-600 border-red-300 hover:bg-red-50 hover:border-red-400 whitespace-nowrap shrink-0"
                            disabled={returningAssetId === asset.asset_id}
                            onClick={() => openRequestModal(asset, true)}
                          >
                            <PaperAirplaneIcon className="w-4 h-4 shrink-0" />
                            <span>Request Again</span>
                          </Button>
                          <button
                            type="button"
                            disabled={returningAssetId === asset.asset_id}
                            onClick={() =>
                              void handleReturnToOperational(asset)
                            }
                            title="Return to Operational"
                            aria-label="Return to Operational"
                            className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-amber-200 bg-amber-50/60 text-amber-700 hover:bg-amber-100 hover:border-amber-300 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1"
                          >
                            <ArrowUturnLeftIcon
                              className={`w-4 h-4 shrink-0 ${
                                returningAssetId === asset.asset_id
                                  ? "animate-pulse"
                                  : ""
                              }`}
                            />
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500 italic">
                          Headmaster only
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* SECTION 4: DISPOSED */}
      <Card className="overflow-hidden border-slate-200 border-t-4 border-t-slate-300">
        <div className="px-5 py-4 sm:px-6 bg-slate-100 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h2 className="text-base md:text-lg font-bold text-slate-700">
              Disposed
            </h2>
            <Badge
              variant="neutral"
              className="tabular-nums-ops bg-slate-200/80 text-slate-700 border-slate-300"
            >
              {disposedAssets.length} total
            </Badge>
          </div>
          <span className="text-xs font-medium text-slate-600">
            Completed write-offs with audit timestamps
          </span>
        </div>

        {disposedAssets.length === 0 ? (
          <div className="py-10 px-4 text-center bg-slate-50/50">
            <ArchiveBoxXMarkIcon className="w-10 h-10 text-slate-400 mx-auto mb-2" />
            <p className="text-sm font-bold text-slate-700">
              No disposal history recorded
            </p>
            <p className="text-xs text-slate-500 mt-1">
              {searchTerm.trim()
                ? "No disposed assets match your search."
                : "Finalized asset write-offs will appear here for auditing."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-fixed w-full min-w-[920px] divide-y divide-slate-200 text-sm">
              {renderSharedColGroup()}
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Asset
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Location
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Timestamps
                  </th>
                  <th className="px-5 py-3 text-left text-xs font-bold text-slate-500 uppercase">
                    Remarks
                  </th>
                  <th className="px-5 py-3 text-right text-xs font-bold text-slate-500 uppercase">
                    Evidence
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {disposedAssets.map((asset) => (
                  <tr key={asset.asset_id} className="hover:bg-slate-50">
                    <td
                      className="px-5 py-3.5 align-top"
                      style={CELL_UNLOCK}
                    >
                      <div className="font-bold text-slate-900 text-sm">
                        {asset.asset_name}
                      </div>
                      <div className="font-mono text-xs text-slate-500">
                        {asset.qr_code_id || asset.asset_id}
                      </div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-700 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span title={locationPaths[asset.location_id]}>
                        {getShortLocation(asset.location_id)}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3.5 text-xs text-slate-500 tabular-nums-ops space-y-0.5 whitespace-nowrap align-top"
                      style={CELL_UNLOCK}
                    >
                      <div>
                        <span className="font-medium text-slate-600">Req:</span>{" "}
                        {formatDate(asset.disposal_requested_at)}
                      </div>
                      <div>
                        <span className="font-medium text-slate-600">
                          Appr:
                        </span>{" "}
                        {formatDate(asset.disposal_approved_at)}
                      </div>
                      <div>
                        <span className="font-medium text-slate-600">
                          Disp:
                        </span>{" "}
                        {formatDate(asset.disposed_at)}
                      </div>
                    </td>
                    <td
                      className="px-5 py-3.5 text-slate-600 align-top"
                      style={CELL_UNLOCK}
                    >
                      <span className="block whitespace-normal leading-snug text-xs text-slate-700">
                        {asset.disposal_remarks || "No remarks recorded."}
                      </span>
                    </td>
                    <td
                      className="px-5 py-3.5 text-right whitespace-nowrap align-top"
                      style={CELL_UNLOCK}
                    >
                      {asset.disposal_evidence_url ? (
                        renderEvidencePreview(asset, "View evidence")
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDetailsAsset(asset)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700 hover:text-sky-900 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 rounded"
                        >
                          <InformationCircleIcon className="w-4 h-4 shrink-0" />
                          <span>Details</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* REQUEST / RESUBMIT DISPOSAL MODAL */}
      {requestModal?.asset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeRequestModal}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
              <div className="px-6 py-4 border-b bg-amber-50/80 border-amber-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <TrashIcon className="w-5 h-5 text-amber-600" />
                  <h3 className="text-lg font-bold text-slate-800">
                    {requestModal.isResubmit
                      ? "Request Disposal Again"
                      : "Request Asset Disposal"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeRequestModal}
                  aria-label="Close disposal request modal"
                  title="Close disposal request modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form onSubmit={handleSubmitRequestModal} className="p-6 space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="font-bold text-slate-900">
                    {requestModal.asset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {requestModal.asset.qr_code_id || requestModal.asset.asset_id}
                  </div>
                </div>

                {requestModal.isResubmit &&
                  requestModal.asset.disposal_remarks && (
                    <div className="bg-red-50/70 border border-red-200 rounded-lg p-3 text-xs text-red-800">
                      <span className="font-bold">Previous Ministry Note:</span>{" "}
                      {requestModal.asset.disposal_remarks}
                    </div>
                  )}

                {recommendationMap[requestModal.asset.asset_id] && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1.5">
                    <p>
                      <span className="font-bold">
                        Staff Recommendation (Read-Only):
                      </span>{" "}
                      {recommendationMap[requestModal.asset.asset_id].note}
                    </p>
                    {(recommendationMap[requestModal.asset.asset_id].proofUrl ||
                      requestModal.asset.image_url) && (
                      <a
                        href={
                          recommendationMap[requestModal.asset.asset_id]
                            .proofUrl || requestModal.asset.image_url
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                      >
                        <PhotoIcon className="w-3.5 h-3.5 shrink-0" />
                        <span>View teacher proof</span>
                      </a>
                    )}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Justification Comment (Required)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={requestRemarks}
                    onChange={(e) => setRequestRemarks(e.target.value)}
                    placeholder="e.g. Updated damage details and repair quote exceeding asset value"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    autoFocus
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    {requestModal.isResubmit
                      ? "Updated Evidence Photo (Required)"
                      : "Evidence Photo (Required)"}
                  </label>
                  <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-300 hover:border-teal-500 rounded-xl p-4 cursor-pointer bg-slate-50/60 transition-colors">
                    <PhotoIcon className="w-7 h-7 text-slate-400 mb-1.5" />
                    <span className="text-xs font-semibold text-slate-700">
                      {evidenceFile
                        ? evidenceFile.name
                        : "Choose photo showing asset condition"}
                    </span>
                    <span className="text-[11px] text-slate-500 mt-0.5">
                      PNG, JPG, or WEBP (auto-compressed before upload)
                    </span>
                    <input
                      type="file"
                      accept="image/*"
                      required
                      onChange={handleEvidenceFileChange}
                      className="hidden"
                    />
                  </label>

                  {evidencePreviewUrl && (
                    <div className="mt-3 rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <img
                        src={evidencePreviewUrl}
                        alt="Disposal evidence preview"
                        className="w-full h-40 object-cover"
                      />
                    </div>
                  )}
                </div>

                {requestError && (
                  <p className="text-xs font-semibold text-red-600">
                    {requestError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    onClick={closeRequestModal}
                    variant="cancel"
                    disabled={submittingRequest}
                    className="flex-1 py-2.5"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={submittingRequest}
                    className="flex-1 py-2.5"
                  >
                    {submittingRequest
                      ? "Uploading & Saving..."
                      : requestModal.isResubmit
                        ? "Resubmit to Ministry"
                        : "Submit to Ministry"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* CONFIRM FINAL DISPOSAL MODAL */}
      {finalizeAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeFinalizeModal}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
              <div className="px-6 py-4 border-b bg-red-50/80 border-red-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ExclamationTriangleIcon className="w-5 h-5 text-red-600" />
                  <h3 className="text-lg font-bold text-slate-800">
                    Confirm Final Disposal
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeFinalizeModal}
                  aria-label="Close disposal modal"
                  title="Close disposal modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form onSubmit={handleConfirmFinalize} className="p-6 space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="font-bold text-slate-900">
                    {finalizeAsset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {finalizeAsset.qr_code_id || finalizeAsset.asset_id}
                  </div>
                </div>

                <div className="space-y-2 text-sm text-slate-600">
                  <p>
                    This asset has been{" "}
                    <span className="font-bold text-emerald-700">
                      approved by the Ministry
                    </span>
                    . Confirming below will permanently write off and mark it as{" "}
                    <span className="font-bold text-red-700">Disposed</span>.
                  </p>
                  {finalizeAsset.disposal_remarks && (
                    <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900">
                      <span className="font-bold">Ministry Remarks:</span>{" "}
                      {finalizeAsset.disposal_remarks}
                    </div>
                  )}
                  {finalizeAsset.disposal_evidence_url && (
                    <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <img
                        src={finalizeAsset.disposal_evidence_url}
                        alt="Approved disposal evidence"
                        className="w-full h-36 object-cover"
                      />
                    </div>
                  )}
                </div>

                {finalizeError && (
                  <p className="text-xs font-semibold text-red-600">
                    {finalizeError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    onClick={closeFinalizeModal}
                    variant="cancel"
                    disabled={finalizing}
                    className="flex-1 py-2.5"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="danger"
                    disabled={finalizing}
                    className="flex-1 py-2.5"
                  >
                    {finalizing ? "Saving..." : "Confirm Disposal"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {/* DISPOSAL DETAILS & EVIDENCE MODAL */}
      {detailsAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setDetailsAsset(null)}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
              <div className="px-6 py-4 border-b border-slate-100 bg-sky-50/70 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <InformationCircleIcon className="w-5 h-5 text-sky-600" />
                  <h3 className="text-lg font-bold text-slate-800">
                    Disposal Record Details
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailsAsset(null)}
                  aria-label="Close disposal details modal"
                  title="Close disposal details modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <div className="p-6 space-y-4 text-sm">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-1">
                  <div className="font-bold text-slate-900">
                    {detailsAsset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {detailsAsset.qr_code_id || detailsAsset.asset_id}
                  </div>
                  <div className="pt-1">
                    <Badge
                      variant={
                        detailsAsset.status === "Disposal Approved"
                          ? "success"
                          : detailsAsset.status === "Disposal Requested"
                            ? "warning"
                            : "danger"
                      }
                    >
                      {detailsAsset.status}
                    </Badge>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Remarks / Justification
                  </p>
                  <p className="text-slate-700 bg-slate-50/70 border border-slate-200/80 rounded-xl p-3">
                    {detailsAsset.disposal_remarks || "No remarks recorded."}
                  </p>
                </div>

                {recommendationMap[detailsAsset.asset_id] && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-amber-700 mb-1">
                      Staff Disposal Recommendation (Read-Only)
                    </p>
                    <p className="text-amber-900 bg-amber-50/70 border border-amber-200 rounded-xl p-3 text-xs leading-snug">
                      {recommendationMap[detailsAsset.asset_id].note}
                    </p>
                  </div>
                )}

                {detailsAsset.disposal_evidence_url && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Evidence Photo
                    </p>
                    <a
                      href={detailsAsset.disposal_evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                      title="Open full image in new tab"
                    >
                      <img
                        src={detailsAsset.disposal_evidence_url}
                        alt="Disposal evidence"
                        className="w-full h-44 object-cover"
                      />
                    </a>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3 tabular-nums-ops">
                  <div>
                    <span className="font-semibold text-slate-700">
                      Requested At:
                    </span>{" "}
                    {formatDateTime(detailsAsset.disposal_requested_at)}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">
                      Approved At:
                    </span>{" "}
                    {formatDateTime(detailsAsset.disposal_approved_at)}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">
                      Disposed At:
                    </span>{" "}
                    {formatDateTime(detailsAsset.disposed_at)}
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setDetailsAsset(null)}
                  variant="cancel"
                  className="w-full py-2.5"
                >
                  Close
                </Button>
              </div>
            </Card>
          </div>
        </div>
      )}

      {/* DISMISS TEACHER RECOMMENDATION MODAL */}
      {dismissModalAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeDismissModal}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardDocumentListIcon className="w-5 h-5 text-slate-600" />
                  <h3 className="text-lg font-bold text-slate-800">
                    Dismiss Recommendation
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeDismissModal}
                  aria-label="Close dismiss recommendation modal"
                  title="Close dismiss recommendation modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form
                onSubmit={handleConfirmDismissRecommendation}
                className="p-6 space-y-4"
              >
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="font-bold text-slate-900">
                    {dismissModalAsset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {dismissModalAsset.qr_code_id || dismissModalAsset.asset_id}
                  </div>
                </div>

                {activeRecommendationMap[dismissModalAsset.asset_id] && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                    <span className="font-bold">Teacher Recommendation:</span>{" "}
                    {activeRecommendationMap[dismissModalAsset.asset_id].note}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Reason / Note (Optional)
                  </label>
                  <textarea
                    rows={3}
                    value={dismissReason}
                    onChange={(e) => setDismissReason(e.target.value)}
                    placeholder="e.g. Asset can be repaired locally or keep in service"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    autoFocus
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Recorded in asset history. Current status (
                    <span className="font-semibold">
                      {dismissModalAsset.status || "Active"}
                    </span>
                    ) will remain unchanged.
                  </p>
                </div>

                {dismissError && (
                  <p className="text-xs font-semibold text-red-600">
                    {dismissError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    className="flex-1 py-2.5"
                    disabled={dismissingRecommendation}
                    onClick={closeDismissModal}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="cancel"
                    className="flex-1 py-2.5 text-red-600 border-red-300 hover:bg-red-50 hover:border-red-400"
                    disabled={dismissingRecommendation}
                  >
                    {dismissingRecommendation
                      ? "Dismissing..."
                      : "Dismiss Recommendation"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
