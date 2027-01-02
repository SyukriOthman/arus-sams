import { useState, useEffect, useMemo, useCallback } from "react";
import QRCode from "qrcode";
import {
  QrCodeIcon,
  ArrowDownTrayIcon,
  PrinterIcon,
  PlusIcon,
  PencilSquareIcon,
  XMarkIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  ArrowsUpDownIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  MagnifyingGlassIcon,
  TrashIcon,
  ArrowUturnLeftIcon,
  ExclamationTriangleIcon,
  PhotoIcon,
  PaperAirplaneIcon,
  ArchiveBoxXMarkIcon,
  InformationCircleIcon,
  WrenchScrewdriverIcon,
} from "@heroicons/react/24/outline";

import { supabase } from "../../supabaseClient";
import EditAssetModal from "./EditAssetModal";
import AssetAnalytics from "./AssetAnalytics";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Badge from "../../components/ui/Badge";
import {
  generateQrId,
  generateAndSaveQR,
  incrementQrCounter,
  insertLogHistory,
} from "../../hooks/useAssets";
import { exportAssetMasterListPdf } from "../../utils/exportAssetMasterListPdf";
import {
  formatDisposalRecommendationLog,
  buildDisposalRecommendationMap,
  buildActiveRecommendationMap,
} from "../../utils/disposalRecommendations";
import { notifyDisposalEvent } from "../../utils/disposalNotifications";

const DISPOSAL_BUCKET = "disposal-evidence";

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

// ── Sort button ───────────────────────────────────────────────────────────────

function SortButton({ label, field, sortField, sortDir, onSort }) {
  const active = sortField === field;
  return (
    <button
      onClick={() => onSort(field)}
      className="flex items-center gap-1 group"
    >
      <span
        className={`text-xs font-bold uppercase ${active ? "text-teal-600" : "text-slate-500"}`}
      >
        {label}
      </span>
      <span
        className={`w-3 h-3 ${active ? "text-teal-600" : "text-slate-300 group-hover:text-slate-400"}`}
      >
        {active ? (
          sortDir === "asc" ? (
            <ChevronUpIcon />
          ) : (
            <ChevronDownIcon />
          )
        ) : (
          <ArrowsUpDownIcon />
        )}
      </span>
    </button>
  );
}

// ── QR Modal ──────────────────────────────────────────────────────────────────

function QrModal({ asset, locationPath, schoolName, onClose }) {
  const [qrDataUrl, setQrDataUrl] = useState(null);

  useEffect(() => {
    if (!asset?.qr_code_id) return;
    QRCode.toDataURL(asset.qr_code_id, {
      width: 400,
      margin: 2,
      color: { dark: "#000000", light: "#ffffff" },
    }).then((url) => setQrDataUrl(url));
  }, [asset?.qr_code_id]);

  useEffect(() => {
    const handler = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onClose]);

  const handleDownload = () => {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = `${asset.qr_code_id}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrint = () => {
    if (!qrDataUrl) return;
    const printWindow = window.open("", "_blank");
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>QR Label — ${asset.qr_code_id}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            display: flex;
            justify-content: center;
            align-items: center;
            min-height: 100vh;
            background: white;
          }
          .label {
            width: 6cm;
            border: 1px solid #ccc;
            border-radius: 8px;
            padding: 12px;
            text-align: center;
          }
          .app-name { font-size: 8px; color: #0d9488; font-weight: bold; letter-spacing: 1px; margin-bottom: 8px; }
          .qr-img { width: 180px; height: 180px; display: block; margin: 0 auto 8px; }
          .qr-id { font-family: monospace; font-size: 13px; font-weight: bold; color: #000; margin-bottom: 3px; }
          .reg-no { font-size: 8px; color: #666; margin-bottom: 6px; word-break: break-all; }
          .asset-name { font-size: 10px; font-weight: bold; color: #111; margin-bottom: 2px; }
          .label-location { font-size: 8px; color: #888; margin-bottom: 2px; }
          .label-school { font-size: 8px; color: #888; }
          @media print { body { background: white; } .label { border: 1px solid #ccc; } }
        </style>
      </head>
      <body>
        <div class="label">
          <div class="app-name">ARUS-SAMS</div>
          <img class="qr-img" src="${qrDataUrl}" alt="QR Code" />
          <div class="qr-id">${asset.qr_code_id}</div>
          <div class="reg-no">${asset.registration_no || "No Registration No."}</div>
          <div class="asset-name">${asset.asset_name}</div>
          <div class="label-location">${locationPath}</div>
          <div class="label-school">${schoolName}</div>
        </div>
        <script>
          window.onload = function() {
            window.print();
            window.onafterprint = function() { window.close(); }
          }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-sm">
        <Card className="w-full">
          <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
            <h2 className="text-base font-bold text-slate-800">
              Asset QR Code
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close QR modal"
              title="Close QR modal"
              className="w-8 h-8 flex items-center justify-center rounded-md hover:bg-slate-100 text-slate-500 hover:text-slate-700 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 text-center">
            <div className="flex items-center justify-center mb-4">
              {qrDataUrl ? (
                <img
                  src={qrDataUrl}
                  alt={`QR code for ${asset.qr_code_id}`}
                  className="w-56 h-56 border border-slate-100 rounded-xl"
                />
              ) : (
                <div className="w-56 h-56 flex items-center justify-center bg-slate-50 rounded-xl border border-slate-200">
                  <div className="w-8 h-8 border-2 border-teal-500 border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>

            <p className="font-mono font-bold text-teal-600 text-lg tracking-wide mb-1">
              {asset.qr_code_id}
            </p>
            {asset.registration_no && (
              <p className="text-xs text-slate-400 break-all mb-3">
                {asset.registration_no}
              </p>
            )}

            <div className="text-left bg-slate-50 rounded-xl p-3 mb-4 space-y-1">
              <p className="text-sm font-bold text-slate-800">
                {asset.asset_name}
              </p>
              {asset.category && (
                <p className="text-xs text-slate-500">{asset.category}</p>
              )}
              {locationPath && (
                <p className="text-xs text-slate-400">{locationPath}</p>
              )}
              {schoolName && (
                <p className="text-xs text-slate-400">{schoolName}</p>
              )}
            </div>

            <div className="flex flex-col sm:flex-row gap-3 mb-3">
              <Button
                onClick={handleDownload}
                disabled={!qrDataUrl}
                className="flex-1 py-2.5 text-sm"
              >
                <ArrowDownTrayIcon className="w-4 h-4" />
                Download PNG
              </Button>
              <Button
                onClick={handlePrint}
                disabled={!qrDataUrl}
                variant="secondary"
                className="flex-1 py-2.5 text-sm"
              >
                <PrinterIcon className="w-4 h-4" />
                Print Label
              </Button>
            </div>

            <Button
              onClick={onClose}
              variant="cancel"
              className="w-full py-2.5 text-sm"
            >
              Close
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
async function loadMasterListData(schoolId) {
  const [assetsRes, locationsRes, schoolRes] = await Promise.all([
    schoolId
      ? supabase
          .from("assets")
          .select("*")
          .eq("school_id", schoolId)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    schoolId
      ? supabase
          .from("locations")
          .select("location_id, location_name, parent_location_id")
          .eq("school_id", schoolId)
      : Promise.resolve({ data: [] }),
    schoolId
      ? supabase
          .from("schools")
          .select("school_name")
          .eq("school_id", schoolId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const assets = assetsRes.data || [];
  const locations = locationsRes.data || [];
  const schoolName = schoolRes.data?.school_name || "";

  const usageMap = {};
  let recommendationMap = {};
  let activeRecommendationMap = {};
  const assetIds = assets.map((a) => a.asset_id);
  if (assetIds.length > 0) {
    const [inspectionsRes, logsRes] = await Promise.all([
      supabase
        .from("asset_inspection")
        .select(
          "asset_id, usage_status, verified_at, asset_condition, remarks, follow_up_action, inspector_name, image_url",
        )
        .in("asset_id", assetIds)
        .order("verified_at", { ascending: false }),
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

    const inspections = inspectionsRes.data || [];
    const logRows = !logsRes.error && logsRes.data ? logsRes.data : [];

    inspections.forEach((row) => {
      if (!usageMap[row.asset_id]) {
        usageMap[row.asset_id] = {
          usage_status: row.usage_status,
          verified_at: row.verified_at,
        };
      }
    });

    recommendationMap = buildDisposalRecommendationMap(inspections, logRows);
    activeRecommendationMap = buildActiveRecommendationMap(
      assets,
      inspections,
      logRows,
    );
  }

  const locMap = {};
  const locationNames = {};
  locations.forEach((loc) => {
    locMap[loc.location_id] = loc;
    locationNames[loc.location_id] = loc.location_name;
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

  return {
    assets,
    usageMap,
    recommendationMap,
    activeRecommendationMap,
    paths,
    locationNames,
    schoolName,
  };
}

export default function AssetMasterList({
  schoolId,
  userRole,
  navigate,
  onDisposalsChanged,
}) {
  const [assets, setAssets] = useState([]);
  const [locationPaths, setLocationPaths] = useState({});
  const [locationNames, setLocationNames] = useState({});
  const [lastUsageMap, setLastUsageMap] = useState({});
  const [disposalRecMap, setDisposalRecMap] = useState({});
  const [activeRecMap, setActiveRecMap] = useState({});
  const [recommendedOnly, setRecommendedOnly] = useState(false);
  const [schoolName, setSchoolName] = useState("");
  const [loading, setLoading] = useState(true);

  // Filtering
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("Operational");

  const [editingAsset, setEditingAsset] = useState(null);
  const [qrModalAsset, setQrModalAsset] = useState(null);
  const [qrToast, setQrToast] = useState(null);
  const [generatingQrFor, setGeneratingQrFor] = useState(null);

  // Custom Headmaster Disposal Modal State: { asset, mode: "request" | "finalize" }
  const [disposalModal, setDisposalModal] = useState(null);
  const [disposalRemarks, setDisposalRemarks] = useState("");
  const [evidenceFile, setEvidenceFile] = useState(null);
  const [evidencePreviewUrl, setEvidencePreviewUrl] = useState("");
  const [disposalError, setDisposalError] = useState("");
  const [disposingAssetId, setDisposingAssetId] = useState(null);
  const [infoModalAsset, setInfoModalAsset] = useState(null);

  // Lightweight In Repair workflow state
  const [repairActionAssetId, setRepairActionAssetId] = useState(null);
  const [recommendModalAsset, setRecommendModalAsset] = useState(null);
  const [recommendNote, setRecommendNote] = useState("");
  const [recommendError, setRecommendError] = useState("");
  const [savingRecommend, setSavingRecommend] = useState(false);

  const [sortField, setSortField] = useState(null);
  const [sortDir, setSortDir] = useState("asc");

  const canEdit = userRole === "headmaster" || userRole === "asset_teacher";
  const canOpenAssetAudit =
    userRole === "headmaster" ||
    userRole === "asset_teacher" ||
    userRole === "standard_teacher";
  const isHeadmaster = userRole === "headmaster";
  const isSuperadmin = userRole === "superadmin";

  const showToast = (msg) => {
    setQrToast(msg);
    setTimeout(() => setQrToast(null), 4000);
  };

  useEffect(() => {
    return () => {
      if (evidencePreviewUrl) {
        URL.revokeObjectURL(evidencePreviewUrl);
      }
    };
  }, [evidencePreviewUrl]);

  const TABS = useMemo(() => {
    return [
      "All",
      "Operational",
      "Evacuated",
      "In Repair",
      "Broken",
      "Disposed",
      "Lost",
    ];
  }, []);

  const currentTab =
    activeTab === "Move Requests" ||
    activeTab === "Disposal Requests" ||
    activeTab === "Request for Audit" ||
    !TABS.includes(activeTab)
      ? "Operational"
      : activeTab;

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  const recommendedCount = useMemo(
    () => Object.keys(activeRecMap).length,
    [activeRecMap],
  );

  const filteredAssets = useMemo(() => {
    return assets.filter((asset) => {
      const matchesSearch =
        (asset.asset_name || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        (asset.qr_code_id || "")
          .toLowerCase()
          .includes(searchTerm.toLowerCase()) ||
        (asset.asset_id || "").toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchesSearch) return false;

      if (recommendedOnly) return Boolean(activeRecMap[asset.asset_id]);

      if (currentTab === "All") return true;
      if (currentTab === "Operational" && asset.status === "Active")
        return true;
      if (currentTab === "Evacuated" && Boolean(asset.home_location_id))
        return true;
      if (currentTab === "In Repair" && asset.status === "Under Maintenance")
        return true;
      if (currentTab === "Broken" && asset.status === "Broken") return true;
      if (currentTab === "Disposed" && asset.status === "Disposed") return true;
      if (currentTab === "Lost" && asset.status === "Lost") return true;

      return false;
    });
  }, [assets, searchTerm, currentTab, recommendedOnly, activeRecMap]);

  const sortedAssets = useMemo(() => {
    if (!sortField) return filteredAssets;
    return [...filteredAssets].sort((a, b) => {
      const va = (a[sortField] || "").toString().toLowerCase();
      const vb = (b[sortField] || "").toString().toLowerCase();
      if (va < vb) return sortDir === "asc" ? -1 : 1;
      if (va > vb) return sortDir === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredAssets, sortField, sortDir]);

  const fetchData = useCallback(async () => {
    if (!schoolId && !isSuperadmin) return;
    setLoading(true);
    try {
      const res = await loadMasterListData(schoolId);
      setAssets(res.assets);
      setLastUsageMap(res.usageMap);
      setDisposalRecMap(res.recommendationMap);
      setActiveRecMap(res.activeRecommendationMap);
      setLocationPaths(res.paths);
      setLocationNames(res.locationNames);
      setSchoolName(res.schoolName);
    } finally {
      setLoading(false);
    }
  }, [schoolId, isSuperadmin]);

  useEffect(() => {
    if (!schoolId && !isSuperadmin) return;
    let ignore = false;

    loadMasterListData(schoolId)
      .then((res) => {
        if (ignore) return;
        setAssets(res.assets);
        setLastUsageMap(res.usageMap);
        setDisposalRecMap(res.recommendationMap);
        setActiveRecMap(res.activeRecommendationMap);
        setLocationPaths(res.paths);
        setLocationNames(res.locationNames);
        setSchoolName(res.schoolName);
      })
      .finally(() => {
        if (!ignore) setLoading(false);
      });

    const channel = supabase
      .channel(`assets-master-${schoolId || "superadmin"}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "assets",
          ...(schoolId ? { filter: `school_id=eq.${schoolId}` } : {}),
        },
        () => {
          loadMasterListData(schoolId).then((res) => {
            if (ignore) return;
            setAssets(res.assets);
            setLastUsageMap(res.usageMap);
            setDisposalRecMap(res.recommendationMap);
            setActiveRecMap(res.activeRecommendationMap);
            setLocationPaths(res.paths);
            setLocationNames(res.locationNames);
          });
        },
      )
      .subscribe();

    return () => {
      ignore = true;
      supabase.removeChannel(channel);
    };
  }, [schoolId, isSuperadmin]);

  const handleGenerateQR = async (assetId) => {
    setGeneratingQrFor(assetId);
    try {
      const { qrId, newNumber } = await generateQrId(supabase, schoolId);
      await generateAndSaveQR(supabase, assetId, qrId);
      await incrementQrCounter(supabase, schoolId, newNumber);
      showToast(`QR generated: ${qrId}`);
      fetchData();
    } catch (err) {
      alert("QR generation failed: " + err.message);
    } finally {
      setGeneratingQrFor(null);
    }
  };

  const handleBulkPrint = async () => {
    const printable = assets.filter((a) => a.qr_code_id);
    if (printable.length === 0) {
      alert("No assets with QR codes found.");
      return;
    }

    const qrUrls = await Promise.all(
      printable.map(async (a) => {
        const url = await QRCode.toDataURL(a.qr_code_id, {
          width: 300,
          margin: 1,
          color: { dark: "#000000", light: "#ffffff" },
        });
        return { asset: a, url };
      }),
    );

    const labelsHtml = qrUrls
      .map(
        ({ asset: a, url }) => `
      <div class="label">
        <div class="app-name">ARUS-SAMS</div>
        <img class="qr-img" src="${url}" />
        <div class="qr-id">${a.qr_code_id}</div>
        <div class="reg-no">${a.registration_no || ""}</div>
        <div class="asset-name">${a.asset_name}</div>
        <div class="school">${schoolName}</div>
      </div>
    `,
      )
      .join("");

    const printWindow = window.open("", "_blank");
    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <title>Bulk QR Labels — ${schoolName}</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: Arial, sans-serif; background: white; padding: 10mm; }
          .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 5mm; }
          .label {
            border: 1px dashed #ccc;
            border-radius: 4px;
            padding: 6px;
            text-align: center;
            page-break-inside: avoid;
          }
          .app-name { font-size: 7px; color: #0d9488; font-weight: bold; margin-bottom: 4px; letter-spacing: 1px; }
          .qr-img { width: 100px; height: 100px; display: block; margin: 0 auto 4px; }
          .qr-id { font-family: monospace; font-size: 9px; font-weight: bold; margin-bottom: 2px; }
          .reg-no { font-size: 6px; color: #666; margin-bottom: 3px; word-break: break-all; }
          .asset-name { font-size: 8px; font-weight: bold; margin-bottom: 1px; }
          .school { font-size: 6px; color: #888; }
          @media print { body { padding: 5mm; } }
        </style>
      </head>
      <body>
        <div class="grid">${labelsHtml}</div>
        <script>
          window.onload = function() {
            window.print();
            window.onafterprint = function() { window.close(); }
          }
        </script>
      </body>
      </html>
    `);
    printWindow.document.close();
  };

  const resetDisposalModalState = () => {
    if (evidencePreviewUrl) {
      URL.revokeObjectURL(evidencePreviewUrl);
    }
    setDisposalModal(null);
    setDisposalRemarks("");
    setEvidenceFile(null);
    setEvidencePreviewUrl("");
    setDisposalError("");
  };

  const openDisposalModal = (asset, mode) => {
    resetDisposalModalState();
    setDisposalModal({ asset, mode });
  };

  const closeDisposalModal = () => {
    if (disposingAssetId) return;
    resetDisposalModalState();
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
      setDisposalError("Please select a valid image file (JPG, PNG, or WEBP).");
      setEvidenceFile(null);
      setEvidencePreviewUrl("");
      return;
    }

    setDisposalError("");
    setEvidenceFile(file);
    setEvidencePreviewUrl(URL.createObjectURL(file));
  };

  const handleConfirmDisposalAction = async (e) => {
    e.preventDefault();
    if (!disposalModal) return;

    const { asset, mode } = disposalModal;
    const trimmedRemarks = disposalRemarks.trim();

    if (mode === "request") {
      if (!trimmedRemarks) {
        setDisposalError("Justification comment is required for disposal.");
        return;
      }
      if (!evidenceFile) {
        setDisposalError(
          "An evidence photo is required to justify the disposal request.",
        );
        return;
      }
    }

    setDisposingAssetId(asset.asset_id);
    setDisposalError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (mode === "request") {
        const compressedFile = await compressImageFile(
          evidenceFile,
          1024,
          0.65,
        );
        const filePath = `${schoolId || "school"}/${asset.asset_id}-${Date.now()}.jpg`;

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
          .eq("asset_id", asset.asset_id);

        if (error) throw error;

        showToast(
          `Disposal request and photo submitted to Ministry for ${asset.asset_name}.`,
        );

        if (activeRecMap[asset.asset_id]) {
          void notifyDisposalEvent({
            event: "disposal_suggestion_decided",
            assetId: asset.asset_id,
            decision: "Submitted to Ministry",
            note: trimmedRemarks,
          });
        }
      } else {
        if (asset.status !== "Disposal Approved") {
          throw new Error(
            "This asset must be approved by the Ministry before disposal.",
          );
        }

        const { error } = await supabase
          .from("assets")
          .update({
            status: "Disposed",
            disposed_by: user?.id || null,
            disposed_at: new Date().toISOString(),
          })
          .eq("asset_id", asset.asset_id)
          .eq("status", "Disposal Approved");

        if (error) throw error;

        showToast(`${asset.asset_name} marked as permanently Disposed.`);
      }

      resetDisposalModalState();
      await fetchData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      setDisposalError(err.message || "Failed to process disposal action.");
    } finally {
      setDisposingAssetId(null);
    }
  };

  const handleReturnToHome = async (asset) => {
    const homePath =
      locationPaths[asset.home_location_id] || "its original room";
    const confirmed = window.confirm(
      `Confirm that ${asset.asset_name} has been physically returned to ${homePath}?`,
    );
    if (!confirmed) return;

    try {
      const { error } = await supabase
        .from("assets")
        .update({
          location_id: asset.home_location_id,
          home_location_id: null,
        })
        .eq("asset_id", asset.asset_id);

      if (error) throw error;

      showToast(`${asset.asset_name} returned to ${homePath}`);
      fetchData();
    } catch (err) {
      alert("Failed to restore asset location: " + err.message);
    }
  };

  const handleMarkRepaired = async (asset) => {
    const confirmed = window.confirm(
      `Confirm that ${asset.asset_name} has been repaired and return it to Operational?`,
    );
    if (!confirmed) return;

    setRepairActionAssetId(asset.asset_id);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const { error } = await supabase
        .from("assets")
        .update({ status: "Active" })
        .eq("asset_id", asset.asset_id)
        .in("status", ["Under Maintenance", "Broken"]);

      if (error) throw error;

      await insertLogHistory(supabase, {
        assetId: asset.asset_id,
        staffId: user?.id || null,
        logDetails: `Marked Repaired: Returned ${asset.asset_name} from ${asset.status} to Active`,
      }).catch(() => {});

      showToast(`${asset.asset_name} marked as Operational.`);
      await fetchData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      alert("Failed to mark asset as repaired: " + err.message);
    } finally {
      setRepairActionAssetId(null);
    }
  };

  const handleSendToMaintenance = async (asset) => {
    const confirmed = window.confirm(
      `Send ${asset.asset_name} to maintenance (In Repair)?`,
    );
    if (!confirmed) return;

    setRepairActionAssetId(asset.asset_id);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      const { error } = await supabase
        .from("assets")
        .update({ status: "Under Maintenance" })
        .eq("asset_id", asset.asset_id)
        .eq("status", "Broken");

      if (error) throw error;

      await insertLogHistory(supabase, {
        assetId: asset.asset_id,
        staffId: user?.id || null,
        logDetails: `Sent to Maintenance: Moved ${asset.asset_name} from Broken to Under Maintenance`,
      }).catch(() => {});

      showToast(`${asset.asset_name} sent to maintenance (In Repair).`);
      await fetchData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      alert("Failed to send asset to maintenance: " + err.message);
    } finally {
      setRepairActionAssetId(null);
    }
  };

  const openRecommendModal = (asset) => {
    setRecommendModalAsset(asset);
    setRecommendNote("");
    setRecommendError("");
  };

  const closeRecommendModal = () => {
    if (savingRecommend) return;
    setRecommendModalAsset(null);
    setRecommendNote("");
    setRecommendError("");
  };

  const handleSubmitRecommendation = async (e) => {
    e.preventDefault();
    if (!recommendModalAsset) return;

    const trimmedNote = recommendNote.trim();
    if (!trimmedNote) {
      setRecommendError("Please enter a short disposal recommendation note.");
      return;
    }

    setSavingRecommend(true);
    setRecommendError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      await insertLogHistory(supabase, {
        assetId: recommendModalAsset.asset_id,
        staffId: user?.id || null,
        logDetails: formatDisposalRecommendationLog(trimmedNote),
      });

      void notifyDisposalEvent({
        event: "disposal_suggestion_received",
        assetId: recommendModalAsset.asset_id,
        note: trimmedNote,
      });

      showToast(
        `Disposal recommendation saved for ${recommendModalAsset.asset_name}.`,
      );
      setRecommendModalAsset(null);
      setRecommendNote("");
      await fetchData();
      if (onDisposalsChanged) onDisposalsChanged();
    } catch (err) {
      setRecommendError(
        err.message || "Failed to save disposal recommendation note.",
      );
    } finally {
      setSavingRecommend(false);
    }
  };

  const closeQrModal = useCallback(() => setQrModalAsset(null), []);

  const handleDownloadPdf = useCallback(() => {
    if (sortedAssets.length === 0) return;
    exportAssetMasterListPdf({
      schoolName: schoolName || "SK Rantau Panjang",
      assets: sortedAssets,
      activeTab: recommendedOnly ? "Rec. Disposal" : currentTab,
      searchTerm,
      locationPaths,
      locationNames,
      lastUsageMap,
    });
  }, [
    sortedAssets,
    schoolName,
    recommendedOnly,
    currentTab,
    searchTerm,
    locationPaths,
    locationNames,
    lastUsageMap,
  ]);

  if (loading) {
    return (
      <div className="text-slate-500 font-bold p-8">Loading master list...</div>
    );
  }

  const getShortLocation = (locId) =>
    locationNames[locId] ||
    locationPaths[locId]?.split(" › ").pop() ||
    "Unassigned";

  const colSpan = canEdit ? 7 : 6;
  const hasQrAssets = assets.some((a) => a.qr_code_id);

  return (
    <div className="fade-in space-y-6 relative">
      {qrToast && (
        <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-teal-600 text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircleIcon className="w-5 h-5 shrink-0" />
          <span>{qrToast}</span>
        </div>
      )}

      {/* Header bar */}
      <Card className="p-4 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl md:text-2xl font-bold text-slate-800">
              Asset Master List
            </h2>
            <p className="text-slate-500 text-sm mt-1">
              {isSuperadmin
                ? "Read-only oversight of school assets and cross-school movement logs."
                : canEdit
                  ? "Manage and track all physical assets registered to this school."
                  : "View all physical assets registered to this school."}
            </p>
          </div>
          <div className="flex items-center gap-2.5 flex-wrap">
            {hasQrAssets && (
              <Button
                onClick={handleBulkPrint}
                variant="secondary"
                className="px-3.5 py-2 text-sm"
              >
                <PrinterIcon className="w-4 h-4" />
                <span>Print All QR</span>
              </Button>
            )}
            <Button
              type="button"
              onClick={handleDownloadPdf}
              disabled={sortedAssets.length === 0}
              variant="secondary"
              className="px-3.5 py-2 text-sm"
            >
              <ArrowDownTrayIcon className="w-4 h-4" />
              <span>Download PDF</span>
            </Button>
            {canEdit && (
              <Button
                onClick={() => navigate("asset-registration")}
                className="px-3.5 py-2 text-sm"
              >
                <PlusIcon className="w-4 h-4" />
                <span>Register New Asset</span>
              </Button>
            )}
          </div>
        </div>
      </Card>

      <AssetAnalytics
        assets={assets}
        title="School Asset Health Overview"
        onAuditReqClick={
          canOpenAssetAudit ? () => navigate("web-audit") : undefined
        }
      />

      {/* Filter and Search Bar */}
      <Card className="p-4 flex flex-col lg:flex-row gap-4 justify-between items-start lg:items-center">
        <div className="flex gap-2 overflow-x-auto pb-2 lg:pb-0 w-full lg:w-auto scrollbar-hide">
          {TABS.map((tab) => (
            <button
              key={tab}
              onClick={() => {
                setRecommendedOnly(false);
                setActiveTab(tab);
              }}
              className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                !recommendedOnly && currentTab === tab
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              <span>{tab}</span>
            </button>
          ))}
          {canEdit && recommendedCount > 0 && (
            <button
              type="button"
              onClick={() => {
                setRecommendedOnly((prev) => {
                  const next = !prev;
                  if (next) setActiveTab("All");
                  return next;
                });
              }}
              aria-pressed={recommendedOnly}
              className={`px-4 py-2 rounded-full text-sm font-bold whitespace-nowrap transition-colors inline-flex items-center gap-1.5 cursor-pointer ${
                recommendedOnly
                  ? "bg-teal-600 text-white shadow-sm"
                  : "bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              }`}
            >
              <span>Rec. Disposal ({recommendedCount})</span>
            </button>
          )}
        </div>
        <div className="flex items-center gap-3 w-full lg:w-auto flex-shrink-0">
          {isHeadmaster && recommendedOnly && (
            <button
              type="button"
              onClick={() => navigate?.("asset-disposal")}
              className="text-xs font-semibold text-teal-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Disposal Inbox
            </button>
          )}
          <div className="relative w-full lg:w-72 flex-shrink-0">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
              <MagnifyingGlassIcon className="h-5 w-5 text-slate-400" />
            </div>
            <input
              type="text"
              placeholder="Search by name or QR..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-slate-300 rounded-lg text-sm focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none transition-all"
            />
          </div>
        </div>
      </Card>

      <Card>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-6 py-4 text-left">
                  <SortButton
                    label="Tag ID (QR)"
                    field="qr_code_id"
                    sortField={sortField}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </th>
                <th className="px-6 py-4 text-left">
                  <SortButton
                    label="Asset Name"
                    field="asset_name"
                    sortField={sortField}
                    sortDir={sortDir}
                    onSort={handleSort}
                  />
                </th>
                <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Category
                </th>
                <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Location
                </th>
                <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                  Last Audited
                </th>
                {canEdit && (
                  <th className="px-6 py-4 text-right text-xs font-bold text-slate-500 uppercase tracking-wider">
                    Actions
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-slate-200">
              {sortedAssets.length === 0 ? (
                <tr>
                  <td
                    colSpan={colSpan}
                    className="px-6 py-12 text-center text-slate-500"
                  >
                    No assets match your search or filter.
                  </td>
                </tr>
              ) : (
                sortedAssets.map((asset) => {
                  const lastAudit = lastUsageMap[asset.asset_id];
                  const isBusy = disposingAssetId === asset.asset_id;

                  let statusVariant = "neutral";
                  if (asset.status === "Active") statusVariant = "success";
                  else if (asset.status === "Disposal Approved")
                    statusVariant = "success";
                  else if (
                    asset.status === "Audit Requested" ||
                    asset.status === "Disposal Requested"
                  )
                    statusVariant = "brand";
                  else if (
                    asset.status === "Under Maintenance" ||
                    asset.status === "Broken"
                  )
                    statusVariant = "warning";
                  else if (
                    asset.status === "Lost" ||
                    asset.status === "Disposed"
                  )
                    statusVariant = "danger";

                  return (
                    <tr
                      key={asset.asset_id}
                      className="hover:bg-slate-50 transition-colors"
                    >
                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {asset.qr_code_id ? (
                          <button
                            onClick={() => setQrModalAsset(asset)}
                            className="font-mono font-bold text-teal-600 hover:text-teal-700 transition-colors"
                          >
                            {asset.qr_code_id}
                          </button>
                        ) : (
                          <Badge variant="warning">No QR</Badge>
                        )}
                      </td>

                      <td className="px-6 py-4 text-sm font-bold text-slate-900 max-w-[200px] leading-snug">
                        {asset.asset_name}
                      </td>

                      <td className="px-6 py-4 text-sm max-w-[220px]">
                        <span className="inline-block px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider bg-slate-100 text-slate-700 border border-slate-200/80 whitespace-normal leading-snug">
                          {asset.category || "Uncategorized"}
                        </span>
                      </td>

                      <td className="px-6 py-4 text-sm font-medium text-slate-700">
                        {asset.home_location_id ? (
                          <div className="space-y-1.5">
                            <div title={locationPaths[asset.location_id]}>
                              <span className="block text-[11px] font-medium text-slate-500">
                                Current Location:
                              </span>
                              <span className="font-bold text-amber-900">
                                {getShortLocation(asset.location_id)}
                              </span>
                            </div>
                            <div title={locationPaths[asset.home_location_id]}>
                              <span className="block text-[11px] font-medium text-slate-500">
                                Home Location:
                              </span>
                              <span className="text-xs font-medium text-slate-700">
                                {getShortLocation(asset.home_location_id)}
                              </span>
                            </div>
                          </div>
                        ) : (
                          <span title={locationPaths[asset.location_id]}>
                            {getShortLocation(asset.location_id)}
                          </span>
                        )}
                      </td>

                      <td className="px-6 py-4 text-sm">
                        {asset.status === "Disposal Approved" ? (
                          <Badge variant="success">DISPOSAL APPROVED</Badge>
                        ) : asset.status === "Disposal Rejected" ||
                          asset.status === "Rejected" ? (
                          <Badge variant="danger">DISPOSAL REJECTED</Badge>
                        ) : asset.status === "Disposal Requested" ? (
                          <Badge variant="warning">DISPOSAL REQUESTED</Badge>
                        ) : asset.status === "Disposed" ? (
                          <Badge variant="danger">DISPOSED</Badge>
                        ) : asset.status === "Lost" ? (
                          <Badge variant="danger">LOST</Badge>
                        ) : asset.status === "Under Maintenance" ? (
                          <Badge variant="warning">UNDER MAINTENANCE</Badge>
                        ) : asset.status === "Broken" ? (
                          <Badge variant="danger">BROKEN</Badge>
                        ) : asset.home_location_id ? (
                          <Badge variant="warning">MOVED</Badge>
                        ) : lastAudit?.usage_status === "In Use" ? (
                          <Badge variant="success">IN USE</Badge>
                        ) : (
                          <Badge variant={statusVariant}>
                            {asset.status || "Unknown"}
                          </Badge>
                        )}
                        {activeRecMap[asset.asset_id] &&
                          (isHeadmaster ? (
                            <button
                              type="button"
                              onClick={() =>
                                openDisposalModal(asset, "request")
                              }
                              className="block text-[11px] font-medium text-amber-800 hover:text-amber-950 hover:underline mt-1 truncate max-w-[180px] cursor-pointer text-left"
                              title={`${activeRecMap[asset.asset_id].note} — Click to open Request Disposal`}
                            >
                              Rec. disposal
                            </button>
                          ) : (
                            <p
                              className="text-[11px] font-medium text-amber-800 mt-1 truncate max-w-[180px]"
                              title={activeRecMap[asset.asset_id].note}
                            >
                              Rec. disposal
                            </p>
                          ))}
                      </td>

                      <td className="px-6 py-4 whitespace-nowrap text-sm">
                        {lastAudit?.verified_at ? (
                          <span className="text-xs text-slate-600 tabular-nums-ops whitespace-nowrap">
                            {new Date(lastAudit.verified_at).toLocaleDateString(
                              "en-MY",
                              {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              },
                            )}
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500 italic">
                            Never audited
                          </span>
                        )}
                      </td>

                      {canEdit && (
                        <td className="px-6 py-4 whitespace-nowrap text-right">
                          {asset.status === "Disposed" ? (
                            <button
                              type="button"
                              onClick={() => setInfoModalAsset(asset)}
                              className="p-2 rounded-lg text-sky-600 hover:bg-sky-50 transition-colors inline-flex items-center justify-center"
                              title="View Disposal Details"
                            >
                              <InformationCircleIcon className="w-5 h-5" />
                            </button>
                          ) : isHeadmaster &&
                            asset.status === "Disposal Approved" ? (
                            <Button
                              onClick={() =>
                                openDisposalModal(asset, "finalize")
                              }
                              disabled={isBusy}
                              variant="danger"
                              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs whitespace-nowrap"
                            >
                              <ArchiveBoxXMarkIcon className="w-4 h-4 shrink-0" />
                              <span>Dispose Asset</span>
                            </Button>
                          ) : (
                            <div className="flex items-center justify-end gap-1.5">
                              {asset.status === "Broken" && (
                                <button
                                  type="button"
                                  onClick={() => handleSendToMaintenance(asset)}
                                  disabled={
                                    repairActionAssetId === asset.asset_id
                                  }
                                  className="p-2 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-50"
                                  title="Send to Maintenance"
                                  aria-label="Send to Maintenance"
                                >
                                  <WrenchScrewdriverIcon className="w-5 h-5" />
                                </button>
                              )}

                              {asset.status === "Under Maintenance" && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkRepaired(asset)}
                                  disabled={
                                    repairActionAssetId === asset.asset_id
                                  }
                                  className="p-2 rounded-lg text-emerald-700 hover:bg-emerald-50 transition-colors disabled:opacity-50"
                                  title="Mark Repaired (Return to Operational)"
                                  aria-label="Mark Repaired"
                                >
                                  <CheckCircleIcon className="w-5 h-5" />
                                </button>
                              )}

                              {!isHeadmaster &&
                                (asset.status === "Broken" ||
                                  asset.status === "Under Maintenance") && (
                                  <button
                                    type="button"
                                    onClick={() => openRecommendModal(asset)}
                                    disabled={
                                      repairActionAssetId === asset.asset_id
                                    }
                                    className="p-2 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors disabled:opacity-50"
                                    title="Recommend Disposal (Add Note for Headmaster)"
                                    aria-label="Recommend Disposal"
                                  >
                                    <ClipboardDocumentListIcon className="w-5 h-5" />
                                  </button>
                                )}

                              {asset.status !== "Disposal Requested" &&
                                asset.home_location_id && (
                                  <button
                                    onClick={() => handleReturnToHome(asset)}
                                    className="p-2 rounded-lg text-amber-700 hover:bg-amber-50 transition-colors"
                                    title="Return Asset to Home Room"
                                  >
                                    <ArrowUturnLeftIcon className="w-5 h-5" />
                                  </button>
                                )}

                              {asset.qr_code_id ? (
                                <button
                                  onClick={() => setQrModalAsset(asset)}
                                  title="View / Print QR Code"
                                  className="p-2 rounded-lg text-teal-600 hover:bg-teal-50 transition-colors"
                                >
                                  <QrCodeIcon className="w-5 h-5" />
                                </button>
                              ) : (
                                <Button
                                  onClick={() =>
                                    handleGenerateQR(asset.asset_id)
                                  }
                                  disabled={generatingQrFor === asset.asset_id}
                                  variant="secondary"
                                  className="px-3 py-1.5 text-xs h-8 whitespace-nowrap"
                                >
                                  {generatingQrFor === asset.asset_id
                                    ? "..."
                                    : "Generate QR"}
                                </Button>
                              )}

                              {asset.status !== "Disposal Requested" && (
                                <button
                                  onClick={() => setEditingAsset(asset)}
                                  className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 transition-colors"
                                  title="Edit"
                                >
                                  <PencilSquareIcon className="w-5 h-5" />
                                </button>
                              )}

                              {isHeadmaster &&
                                ![
                                  "Disposal Requested",
                                  "Disposal Approved",
                                  "Disposed",
                                  "Lost",
                                ].includes(asset.status) && (
                                  <button
                                    onClick={() =>
                                      openDisposalModal(asset, "request")
                                    }
                                    disabled={isBusy}
                                    className="p-2 rounded-lg text-red-600 hover:bg-red-50 transition-colors"
                                    title="Request Disposal (Send to Ministry)"
                                  >
                                    <PaperAirplaneIcon className="w-5 h-5" />
                                  </button>
                                )}
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* CUSTOM HEADMASTER DISPOSAL MODAL */}
      {disposalModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeDisposalModal}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
              <div
                className={`px-6 py-4 border-b flex items-center justify-between ${
                  disposalModal.mode === "request"
                    ? "bg-amber-50/80 border-amber-100"
                    : "bg-red-50/80 border-red-100"
                }`}
              >
                <div className="flex items-center gap-2">
                  {disposalModal.mode === "request" ? (
                    <TrashIcon className="w-5 h-5 text-amber-600" />
                  ) : (
                    <ExclamationTriangleIcon className="w-5 h-5 text-red-600" />
                  )}
                  <h3 className="text-lg font-bold text-slate-800">
                    {disposalModal.mode === "request"
                      ? "Request Asset Disposal"
                      : "Confirm Final Disposal"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeDisposalModal}
                  aria-label="Close disposal modal"
                  title="Close disposal modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form
                onSubmit={handleConfirmDisposalAction}
                className="p-6 space-y-4"
              >
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="font-bold text-slate-900">
                    {disposalModal.asset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {disposalModal.asset.qr_code_id ||
                      disposalModal.asset.asset_id}
                  </div>
                </div>

                {disposalModal.mode === "request" ? (
                  <>
                    {disposalRecMap[disposalModal.asset.asset_id] && (
                      <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-900 space-y-1">
                        <p className="font-bold uppercase tracking-wider text-[11px] text-amber-800">
                          Staff Disposal Recommendation (Read-Only)
                        </p>
                        <p className="leading-snug">
                          {disposalRecMap[disposalModal.asset.asset_id].note}
                        </p>
                        <p className="text-[11px] text-amber-700">
                          {disposalRecMap[disposalModal.asset.asset_id].source}
                          {disposalRecMap[disposalModal.asset.asset_id].author
                            ? ` · ${disposalRecMap[disposalModal.asset.asset_id].author}`
                            : ""}
                          {disposalRecMap[disposalModal.asset.asset_id]
                            .recordedAt
                            ? ` · ${new Date(
                                disposalRecMap[disposalModal.asset.asset_id]
                                  .recordedAt,
                              ).toLocaleDateString("en-MY", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}`
                            : ""}
                        </p>
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Justification Comment (Required)
                      </label>
                      <textarea
                        rows={3}
                        required
                        value={disposalRemarks}
                        onChange={(e) => setDisposalRemarks(e.target.value)}
                        placeholder="e.g. Rosak teruk akibat banjir dan kos pembaikan melebihi nilai semasa"
                        className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                        autoFocus
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                        Evidence Photo (Required)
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
                  </>
                ) : (
                  <div className="space-y-2 text-sm text-slate-600">
                    <p>
                      This asset has been{" "}
                      <span className="font-bold text-emerald-700">
                        approved by the Ministry
                      </span>
                      . Confirming below will permanently write off and mark it
                      as{" "}
                      <span className="font-bold text-red-700">Disposed</span>.
                    </p>
                    {disposalModal.asset.disposal_remarks && (
                      <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900">
                        <span className="font-bold">Ministry Remarks:</span>{" "}
                        {disposalModal.asset.disposal_remarks}
                      </div>
                    )}
                    {disposalModal.asset.disposal_evidence_url && (
                      <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                        <img
                          src={disposalModal.asset.disposal_evidence_url}
                          alt="Approved disposal evidence"
                          className="w-full h-36 object-cover"
                        />
                      </div>
                    )}
                  </div>
                )}

                {disposalError && (
                  <p className="text-xs font-semibold text-red-600">
                    {disposalError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    onClick={closeDisposalModal}
                    variant="cancel"
                    disabled={Boolean(disposingAssetId)}
                    className="flex-1 py-2.5"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant={
                      disposalModal.mode === "request" ? "primary" : "danger"
                    }
                    disabled={Boolean(disposingAssetId)}
                    className="flex-1 py-2.5"
                  >
                    {disposingAssetId
                      ? "Uploading & Saving..."
                      : disposalModal.mode === "request"
                        ? "Submit to Ministry"
                        : "Confirm Disposal"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {infoModalAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={() => setInfoModalAsset(null)}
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
                  onClick={() => setInfoModalAsset(null)}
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
                    {infoModalAsset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {infoModalAsset.qr_code_id || infoModalAsset.asset_id}
                  </div>
                  <div className="pt-1">
                    <Badge variant="danger">Disposed</Badge>
                  </div>
                </div>

                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Remarks / Justification
                  </p>
                  <p className="text-slate-700 bg-slate-50/70 border border-slate-200/80 rounded-xl p-3">
                    {infoModalAsset.disposal_remarks || "No remarks recorded."}
                  </p>
                </div>

                {infoModalAsset.disposal_evidence_url && (
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                      Evidence Photo
                    </p>
                    <a
                      href={infoModalAsset.disposal_evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      className="block rounded-xl overflow-hidden border border-slate-200 bg-slate-100"
                      title="Open full image in new tab"
                    >
                      <img
                        src={infoModalAsset.disposal_evidence_url}
                        alt="Disposal evidence"
                        className="w-full h-44 object-cover"
                      />
                    </a>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2 text-xs text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl p-3">
                  <div>
                    <span className="font-semibold text-slate-700">
                      Requested At:
                    </span>{" "}
                    {infoModalAsset.disposal_requested_at
                      ? new Date(
                          infoModalAsset.disposal_requested_at,
                        ).toLocaleString()
                      : "—"}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">
                      Approved At:
                    </span>{" "}
                    {infoModalAsset.disposal_approved_at
                      ? new Date(
                          infoModalAsset.disposal_approved_at,
                        ).toLocaleString()
                      : "—"}
                  </div>
                  <div>
                    <span className="font-semibold text-slate-700">
                      Disposed At:
                    </span>{" "}
                    {infoModalAsset.disposed_at
                      ? new Date(infoModalAsset.disposed_at).toLocaleString()
                      : "—"}
                  </div>
                </div>

                <Button
                  type="button"
                  onClick={() => setInfoModalAsset(null)}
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

      {editingAsset && (
        <EditAssetModal
          schoolId={schoolId}
          asset={editingAsset}
          onClose={() => setEditingAsset(null)}
          refreshData={fetchData}
        />
      )}

      {recommendModalAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeRecommendModal}
          />
          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-amber-100 bg-amber-50/80 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ClipboardDocumentListIcon className="w-5 h-5 text-amber-700" />
                  <h3 className="text-lg font-bold text-slate-800">
                    Recommend Disposal
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeRecommendModal}
                  aria-label="Close recommendation modal"
                  title="Close recommendation modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>
              <form
                onSubmit={handleSubmitRecommendation}
                className="p-6 space-y-4"
              >
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="font-bold text-slate-900">
                    {recommendModalAsset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {recommendModalAsset.qr_code_id ||
                      recommendModalAsset.asset_id}
                  </div>
                </div>

                {disposalRecMap[recommendModalAsset.asset_id] && (
                  <div className="bg-amber-50/70 border border-amber-200 rounded-lg p-3 text-xs text-amber-900">
                    <span className="font-bold">Latest note:</span>{" "}
                    {disposalRecMap[recommendModalAsset.asset_id].note}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    Note for Headmaster (Required)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={recommendNote}
                    onChange={(e) => setRecommendNote(e.target.value)}
                    placeholder="e.g. Repair quote exceeds replacement cost; recommend disposal review"
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    autoFocus
                  />
                  <p className="text-[11px] text-slate-500 mt-1.5">
                    Saved as a read-only note in history. Asset status stays{" "}
                    <span className="font-semibold">
                      {recommendModalAsset.status}
                    </span>{" "}
                    until the Headmaster submits a formal disposal request.
                  </p>
                </div>

                {recommendError && (
                  <p className="text-xs font-semibold text-red-600">
                    {recommendError}
                  </p>
                )}

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="cancel"
                    className="flex-1 py-2.5"
                    disabled={savingRecommend}
                    onClick={closeRecommendModal}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    className="flex-1 py-2.5"
                    disabled={savingRecommend}
                  >
                    {savingRecommend ? "Saving..." : "Save Note"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {qrModalAsset && (
        <QrModal
          asset={qrModalAsset}
          locationPath={locationPaths[qrModalAsset.location_id] || "Unassigned"}
          schoolName={schoolName}
          onClose={closeQrModal}
        />
      )}
    </div>
  );
}
