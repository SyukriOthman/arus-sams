import {
  ChartBarIcon,
  Squares2X2Icon,
  CheckCircleIcon,
  ClipboardDocumentCheckIcon,
  PaperAirplaneIcon,
  WrenchScrewdriverIcon,
  ArchiveBoxXMarkIcon,
  MagnifyingGlassCircleIcon,
} from "@heroicons/react/24/outline";

export default function AssetAnalytics({
  assets,
  title = "Asset Intelligence",
  onAuditReqClick,
}) {
  if (!assets || assets.length === 0) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-8 text-center">
        <p className="text-slate-500 font-medium">No asset data available yet.</p>
      </div>
    );
  }

  // 1. Calculate Metrics based on the strict database statuses
  const total = assets.length;
  const active = assets.filter((a) => a.status === "Active").length;
  const auditReq = assets.filter((a) => a.status === "Audit Requested").length;
  const disposalReq = assets.filter(
    (a) => a.status === "Disposal Requested" || a.status === "Disposal Approved"
  ).length;
  const maintenance = assets.filter(
    (a) => a.status === "Under Maintenance" || a.status === "Broken"
  ).length;
  const disposed = assets.filter((a) => a.status === "Disposed").length;
  const lost = assets.filter((a) => a.status === "Lost").length;

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden fade-in">
      {/* HEADER */}
      <div className="p-6 border-b border-slate-200 flex items-center gap-3 bg-slate-50">
        <div className="p-2 bg-blue-100 rounded-lg">
          <ChartBarIcon className="w-6 h-6 text-blue-600" />
        </div>
        <div>
          <h3 className="text-lg font-bold text-slate-800">{title}</h3>
          <p className="text-sm text-slate-500">Real-time status overview of regional equipment</p>
        </div>
      </div>

      {/* METRIC GRID */}
      <div className="p-6 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
        {/* Total Card */}
        <div className="bg-slate-50 p-4 rounded-lg border border-slate-200">
          <p className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
            <Squares2X2Icon className="w-4 h-4" /> Total
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-slate-800 mt-1">{total}</p>
        </div>

        {/* Operational */}
        <div className="bg-green-50 p-4 rounded-lg border border-green-200">
          <p className="text-xs font-bold text-green-700 uppercase tracking-wider flex items-center gap-1">
            <CheckCircleIcon className="w-4 h-4" /> Operational
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-green-800 mt-1">{active}</p>
        </div>

        {/* Audit Requested */}
        {onAuditReqClick ? (
          <button
            type="button"
            onClick={onAuditReqClick}
            title="Open Asset Audit queue"
            className="bg-indigo-50 p-4 rounded-lg border border-indigo-200 text-left cursor-pointer hover:bg-indigo-100/80 hover:border-indigo-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          >
            <p className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1">
              <ClipboardDocumentCheckIcon className="w-4 h-4" /> Audit Req
            </p>
            <p className="text-3xl font-black tabular-nums-ops text-indigo-800 mt-1">{auditReq}</p>
          </button>
        ) : (
          <div className="bg-indigo-50 p-4 rounded-lg border border-indigo-200">
            <p className="text-xs font-bold text-indigo-700 uppercase tracking-wider flex items-center gap-1">
              <ClipboardDocumentCheckIcon className="w-4 h-4" /> Audit Req
            </p>
            <p className="text-3xl font-black tabular-nums-ops text-indigo-800 mt-1">{auditReq}</p>
          </div>
        )}

        {/* Disposal Requested / Approved */}
        <div className="bg-purple-50 p-4 rounded-lg border border-purple-200">
          <p className="text-xs font-bold text-purple-700 uppercase tracking-wider flex items-center gap-1">
            <PaperAirplaneIcon className="w-4 h-4" /> Disposal Req
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-purple-800 mt-1">{disposalReq}</p>
        </div>

        {/* In Repair / Broken */}
        <div className="bg-amber-50 p-4 rounded-lg border border-amber-200">
          <p className="text-xs font-bold text-amber-700 uppercase tracking-wider flex items-center gap-1">
            <WrenchScrewdriverIcon className="w-4 h-4" /> In Repair
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-amber-800 mt-1">{maintenance}</p>
        </div>

        {/* Disposed */}
        <div className="bg-red-50 p-4 rounded-lg border border-red-200">
          <p className="text-xs font-bold text-red-700 uppercase tracking-wider flex items-center gap-1">
            <ArchiveBoxXMarkIcon className="w-4 h-4" /> Disposed
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-red-800 mt-1">{disposed}</p>
        </div>

        {/* Lost */}
        <div className="bg-rose-50 p-4 rounded-lg border border-rose-200">
          <p className="text-xs font-bold text-rose-700 uppercase tracking-wider flex items-center gap-1">
            <MagnifyingGlassCircleIcon className="w-4 h-4" /> Lost
          </p>
          <p className="text-3xl font-black tabular-nums-ops text-rose-800 mt-1">{lost}</p>
        </div>
      </div>

      {/* VISUAL HEALTH BAR */}
      <div className="px-6 pb-6">
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2">Inventory Health Distribution</p>
        <div className="w-full h-3 bg-slate-100 rounded-full flex overflow-hidden border border-slate-200">
          <div style={{ width: `${(active / total) * 100}%` }} className="bg-green-500" title="Operational"></div>
          <div style={{ width: `${(auditReq / total) * 100}%` }} className="bg-indigo-400" title="Audit Requested"></div>
          <div style={{ width: `${(disposalReq / total) * 100}%` }} className="bg-purple-500" title="Disposal Requested / Approved"></div>
          <div style={{ width: `${(maintenance / total) * 100}%` }} className="bg-amber-500" title="In Repair"></div>
          <div style={{ width: `${(disposed / total) * 100}%` }} className="bg-red-500" title="Disposed"></div>
          <div style={{ width: `${(lost / total) * 100}%` }} className="bg-rose-400" title="Lost"></div>
        </div>
      </div>
    </div>
  );
}