import { useState, useEffect, useCallback, useMemo } from "react";
import { supabase } from "../../supabaseClient";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import Badge from "../../components/ui/Badge";
import {
  UserPlusIcon,
  PlusCircleIcon,
  CheckCircleIcon,
  XMarkIcon,
  TrashIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";

import SchoolsTable from "./SchoolsTable";
import StaffTable from "./StaffTable";
import AddSchoolModal from "./AddSchoolModal";
import EditSchoolModal from "./EditSchoolModal";
import AddStaffModal from "./AddStaffModal";
import EditStaffModal from "./EditStaffModal";
import MinistryOverview from "./MinistryOverview";
import AssetAnalytics from "../assets/AssetAnalytics";
import { notifyDisposalEvent } from "../../utils/disposalNotifications";

async function loadMinistryData() {
  const [schoolsRes, staffRes, assetsRes] = await Promise.all([
    supabase
      .from("schools")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("staff")
      .select(`*, schools (school_name)`),
    supabase
      .from("assets")
      .select("*"),
  ]);

  if (schoolsRes.error) console.error("Schools fetch error:", schoolsRes.error.message);
  if (staffRes.error) console.error("Staff fetch error:", staffRes.error.message);
  if (assetsRes.error) console.error("Assets fetch error:", assetsRes.error.message);

  return {
    schoolsData: schoolsRes.data || null,
    staffData: staffRes.data || null,
    assetsData: assetsRes.data || null,
  };
}

export default function SuperAdminDashboard() {
  const [schools, setSchools] = useState([]);
  const [globalStaff, setGlobalStaff] = useState([]);
  const [globalAssets, setGlobalAssets] = useState([]);

  const [activeTab, setActiveTab] = useState("overview");
  const [processingAssetId, setProcessingAssetId] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);
  const [staffActionError, setStaffActionError] = useState("");

  const [decisionModal, setDecisionModal] = useState(null);
  const [decisionRemarks, setDecisionRemarks] = useState("");
  const [decisionError, setDecisionError] = useState("");

  const [isSchoolModalOpen, setIsSchoolModalOpen] = useState(false);
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);

  const [editingSchool, setEditingSchool] = useState(null);
  const [editingStaff, setEditingStaff] = useState(null);

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 4000);
  };

  const fetchSystemData = useCallback(async () => {
    const { schoolsData, staffData, assetsData } = await loadMinistryData();
    if (schoolsData) setSchools(schoolsData);
    if (staffData) setGlobalStaff(staffData);
    if (assetsData) setGlobalAssets(assetsData);
  }, []);

  useEffect(() => {
    let ignore = false;

    loadMinistryData().then(({ schoolsData, staffData, assetsData }) => {
      if (ignore) return;
      if (schoolsData) setSchools(schoolsData);
      if (staffData) setGlobalStaff(staffData);
      if (assetsData) setGlobalAssets(assetsData);
    });

    return () => {
      ignore = true;
    };
  }, []);

  const schoolNameMap = useMemo(() => {
    const map = {};
    schools.forEach((s) => {
      map[s.school_id] = s.school_name;
    });
    return map;
  }, [schools]);

  const staffNameMap = useMemo(() => {
    const map = {};
    globalStaff.forEach((st) => {
      if (st.id) map[st.id] = st.full_name || st.name || st.email || "Staff";
      if (st.user_id) map[st.user_id] = st.full_name || st.name || st.email || "Staff";
    });
    return map;
  }, [globalStaff]);

  const pendingDisposalAssets = useMemo(() => {
    return globalAssets
      .filter((a) => a.status === "Disposal Requested")
      .sort((a, b) => {
        const tA = a.disposal_requested_at ? new Date(a.disposal_requested_at).getTime() : 0;
        const tB = b.disposal_requested_at ? new Date(b.disposal_requested_at).getTime() : 0;
        return tB - tA;
      });
  }, [globalAssets]);

  const handleDeleteSchool = async (schoolId, schoolName) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to permanently delete ${schoolName}?`
    );
    if (!confirmDelete) return;

    const { error } = await supabase
      .from("schools")
      .delete()
      .eq("school_id", schoolId);

    if (error) {
      alert(
        "Failed to delete school. Make sure no staff members are assigned to this school before deleting. \n\nError: " +
          error.message
      );
    } else {
      fetchSystemData();
    }
  };

  const handleDeleteStaff = async (staffId, staffName) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to permanently delete user ${staffName} and their login account?`
    );
    if (!confirmDelete) return;

    setStaffActionError("");

    const { data, error } = await supabase.functions.invoke("delete-staff-user", {
      body: { staff_id: staffId },
    });

    if (error || !data?.ok) {
      let message = error?.message || data?.error || "Failed to delete user.";
      let partialDelete = false;

      try {
        if (error?.context && typeof error.context.json === "function") {
          const payload = await error.context.json();
          if (typeof payload?.error === "string" && payload.error) {
            message = payload.error;
          } else if (payload?.error?.message) {
            message = payload.error.message;
          }
          partialDelete = Boolean(payload?.partial_delete);
        }
      } catch {
        // Keep fallback error message if response body is not JSON
      }

      setStaffActionError(
        partialDelete
          ? `${message} (The staff profile row was removed, but the login account still exists.)`
          : message
      );
      if (partialDelete) {
        await fetchSystemData();
      }
      return;
    }

    showToast(`Deleted user ${staffName}.`);
    await fetchSystemData();
  };

  const openDecisionModal = (asset, action) => {
    setDecisionModal({ asset, action });
    setDecisionRemarks(action === "approve" ? "Approved by Ministry" : "");
    setDecisionError("");
  };

  const closeDecisionModal = () => {
    if (processingAssetId) return;
    setDecisionModal(null);
    setDecisionRemarks("");
    setDecisionError("");
  };

  const handleConfirmDecision = async (e) => {
    e.preventDefault();
    if (!decisionModal) return;

    const { asset, action } = decisionModal;
    const trimmedRemarks = decisionRemarks.trim();

    if (action === "reject" && !trimmedRemarks) {
      setDecisionError("Please provide a reason for rejecting this disposal request.");
      return;
    }

    setProcessingAssetId(asset.asset_id);
    setDecisionError("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (action === "approve") {
        const { error } = await supabase
          .from("assets")
          .update({
            status: "Disposal Approved",
            disposal_approved_by: user?.id || null,
            disposal_approved_at: new Date().toISOString(),
            disposal_remarks: trimmedRemarks || "Approved by Ministry",
          })
          .eq("asset_id", asset.asset_id);

        if (error) throw error;

        void notifyDisposalEvent({
          event: "disposal_request_decided",
          assetId: asset.asset_id,
          decision: "Approved",
          note: trimmedRemarks || "Approved by Ministry",
        });

        showToast(
          `Approved disposal for ${asset.asset_name}. Headmaster can now finalize disposal.`
        );
      } else {
        const { error } = await supabase
          .from("assets")
          .update({
            status: "Disposal Rejected",
            disposal_approved_by: null,
            disposal_approved_at: null,
            disposal_remarks: `Rejected: ${trimmedRemarks}`,
          })
          .eq("asset_id", asset.asset_id);

        if (error) throw error;

        void notifyDisposalEvent({
          event: "disposal_request_decided",
          assetId: asset.asset_id,
          decision: "Rejected",
          note: trimmedRemarks,
        });

        showToast(`Rejected disposal request for ${asset.asset_name}.`);
      }

      setDecisionModal(null);
      setDecisionRemarks("");
      await fetchSystemData();
    } catch (err) {
      setDecisionError(err.message || "Failed to save Ministry decision.");
    } finally {
      setProcessingAssetId(null);
    }
  };

  return (
    <div className="fade-in space-y-8 relative">
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 px-5 py-3 bg-teal-600 text-white text-sm font-bold rounded-xl shadow-lg flex items-center gap-2">
          <CheckCircleIcon className="w-5 h-5 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {staffActionError && (
        <div className="flex items-start justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-semibold">
          <div className="flex items-start gap-2.5">
            <ExclamationTriangleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <span>{staffActionError}</span>
          </div>
          <button
            type="button"
            onClick={() => setStaffActionError("")}
            aria-label="Dismiss error"
            className="text-red-400 hover:text-red-600 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      <div className="flex flex-col md:flex-row justify-between items-center bg-slate-900 p-8 rounded-2xl shadow-lg text-white gap-6">
        <div>
          <h2 className="text-3xl font-bold text-teal-400">Ministry Portal</h2>
          <p className="text-slate-400 mt-2">
            Manage all registered schools, staff directory, and asset disposal approvals.
          </p>
        </div>
        <div className="flex flex-col sm:flex-row gap-4 w-full md:w-auto">
          <Button
            onClick={() => setIsStaffModalOpen(true)}
            variant="secondary"
            className="whitespace-nowrap"
          >
            <UserPlusIcon className="w-5 h-5" />
            Add System User
          </Button>
          <Button
            onClick={() => setIsSchoolModalOpen(true)}
            variant="primary"
            className="whitespace-nowrap"
          >
            <PlusCircleIcon className="w-5 h-5" />
            Onboard New School
          </Button>
        </div>
      </div>

      <div className="flex gap-6 border-b border-slate-200 overflow-x-auto">
        <button
          onClick={() => setActiveTab("overview")}
          className={`pb-3 font-bold text-lg whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "overview"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Global Overview
        </button>
        <button
          onClick={() => setActiveTab("disposals")}
          className={`pb-3 font-bold text-lg whitespace-nowrap transition-colors flex items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "disposals"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          <span>Disposal Approvals</span>
          {pendingDisposalAssets.length > 0 && (
            <span className="px-2 py-0.5 text-xs font-bold tabular-nums-ops rounded-full bg-amber-100 text-amber-800">
              {pendingDisposalAssets.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab("schools")}
          className={`pb-3 font-bold text-lg whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "schools"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Schools Database
        </button>
        <button
          onClick={() => setActiveTab("staff")}
          className={`pb-3 font-bold text-lg whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "staff"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900"
          }`}
        >
          Staff Directory
        </button>
      </div>

      {activeTab === "overview" && (
        <div className="space-y-8">
          <MinistryOverview />
          <AssetAnalytics assets={globalAssets} />
        </div>
      )}

      {activeTab === "disposals" && (
        <div className="fade-in">
          <Card>
            <div className="p-6 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
                  <TrashIcon className="w-5 h-5 text-teal-600" />
                  Pending School Disposal Requests
                </h3>
                <p className="text-sm text-slate-500 mt-1">
                  Review disposal requests submitted by school Headmasters before final write-off.
                </p>
              </div>
              <Badge variant="brand">
                {pendingDisposalAssets.length} Pending
              </Badge>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                      School
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Asset
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Value
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Requested By
                    </th>
                    <th className="px-6 py-4 text-left text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Remarks & Evidence
                    </th>
                    <th className="px-6 py-4 text-right text-xs font-bold text-slate-500 uppercase tracking-wider">
                      Decision
                    </th>
                  </tr>
                </thead>
                <tbody className="bg-white divide-y divide-slate-200">
                  {pendingDisposalAssets.length === 0 ? (
                    <tr>
                      <td
                        colSpan={6}
                        className="px-6 py-12 text-center text-slate-500"
                      >
                        No pending asset disposal requests across schools.
                      </td>
                    </tr>
                  ) : (
                    pendingDisposalAssets.map((asset) => {
                      const isBusy = processingAssetId === asset.asset_id;
                      const requesterName = asset.disposal_requested_by
                        ? staffNameMap[asset.disposal_requested_by] || "Headmaster"
                        : "Headmaster";

                      return (
                        <tr
                          key={asset.asset_id}
                          className="hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-6 py-4 text-sm font-semibold text-slate-800">
                            {schoolNameMap[asset.school_id] || "Unknown School"}
                          </td>
                          <td className="px-6 py-4 text-sm">
                            <div className="font-bold text-slate-900">
                              {asset.asset_name}
                            </div>
                            <div className="text-xs font-mono text-slate-500 mt-0.5">
                              {asset.qr_code_id || asset.asset_id}
                            </div>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-sm tabular-nums-ops text-slate-700">
                            RM{" "}
                            {Number(
                              asset.acquisition_price || asset.purchase_price || 0
                            ).toLocaleString()}
                          </td>
                          <td className="px-6 py-4 text-sm text-slate-700">
                            <div className="font-medium">{requesterName}</div>
                            {asset.disposal_requested_at && (
                              <div className="text-xs tabular-nums-ops text-slate-500">
                                {new Date(
                                  asset.disposal_requested_at
                                ).toLocaleDateString()}
                              </div>
                            )}
                          </td>
                          <td className="px-6 py-4 text-xs text-slate-600 max-w-[240px]">
                            <div>
                              {asset.disposal_remarks || (
                                <span className="italic text-slate-500">
                                  No remarks provided
                                </span>
                              )}
                            </div>
                            {asset.disposal_evidence_url && (
                              <a
                                href={asset.disposal_evidence_url}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-block mt-1.5"
                                title="View full evidence photo"
                              >
                                <img
                                  src={asset.disposal_evidence_url}
                                  alt="Disposal evidence"
                                  className="w-16 h-12 object-cover rounded-lg border border-slate-200 hover:opacity-90"
                                />
                              </a>
                            )}
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap text-right">
                            <div className="inline-flex items-center gap-2">
                              <Button
                                onClick={() => openDecisionModal(asset, "approve")}
                                disabled={isBusy}
                                variant="primary"
                                className="px-3 py-1.5 text-xs"
                              >
                                <CheckCircleIcon className="w-4 h-4" />
                                Approve
                              </Button>
                              <Button
                                onClick={() => openDecisionModal(asset, "reject")}
                                disabled={isBusy}
                                variant="danger"
                                className="px-3 py-1.5 text-xs"
                              >
                                <XMarkIcon className="w-4 h-4" />
                                Reject
                              </Button>
                            </div>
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
      )}

      {activeTab === "schools" && (
        <div className="fade-in">
          <SchoolsTable
            schools={schools}
            globalStaff={globalStaff}
            globalAssets={globalAssets}
            onEdit={setEditingSchool}
            onDelete={handleDeleteSchool}
          />
        </div>
      )}

      {activeTab === "staff" && (
        <div className="fade-in">
          <StaffTable
            globalStaff={globalStaff}
            onEdit={setEditingStaff}
            onDelete={handleDeleteStaff}
          />
        </div>
      )}

      {decisionModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            onClick={closeDecisionModal}
          />

          <div className="relative z-10 w-full max-w-md">
            <Card className="w-full shadow-2xl overflow-hidden max-h-[90vh] overflow-y-auto">
              <div
                className={`px-6 py-4 border-b flex items-center justify-between ${
                  decisionModal.action === "approve"
                    ? "bg-teal-50/70 border-teal-100"
                    : "bg-red-50/70 border-red-100"
                }`}
              >
                <div className="flex items-center gap-2">
                  {decisionModal.action === "approve" ? (
                    <CheckCircleIcon className="w-5 h-5 text-teal-600" />
                  ) : (
                    <ExclamationTriangleIcon className="w-5 h-5 text-red-600" />
                  )}
                  <h3 className="text-lg font-bold text-slate-800">
                    {decisionModal.action === "approve"
                      ? "Approve Disposal Request"
                      : "Reject Disposal Request"}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeDecisionModal}
                  aria-label="Close modal"
                  title="Close modal"
                  className="p-1 hover:bg-slate-200/70 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <XMarkIcon className="w-5 h-5 text-slate-500" />
                </button>
              </div>

              <form onSubmit={handleConfirmDecision} className="p-6 space-y-4">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-sm space-y-1">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    {schoolNameMap[decisionModal.asset.school_id] || "School"}
                  </div>
                  <div className="font-bold text-slate-900">
                    {decisionModal.asset.asset_name}
                  </div>
                  <div className="font-mono text-xs text-slate-500">
                    {decisionModal.asset.qr_code_id || decisionModal.asset.asset_id}
                  </div>
                </div>

                {decisionModal.asset.disposal_evidence_url && (
                  <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                    <a
                      href={decisionModal.asset.disposal_evidence_url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open full image in new tab"
                    >
                      <img
                        src={decisionModal.asset.disposal_evidence_url}
                        alt="Disposal evidence"
                        className="w-full h-44 object-cover"
                      />
                    </a>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1.5">
                    {decisionModal.action === "approve"
                      ? "Ministry Approval Remarks (Optional)"
                      : "Reason for Rejection (Required)"}
                  </label>
                  <textarea
                    rows={3}
                    value={decisionRemarks}
                    onChange={(e) => setDecisionRemarks(e.target.value)}
                    placeholder={
                      decisionModal.action === "approve"
                        ? "e.g. Approved per KEW.PA-17 inspection report"
                        : "e.g. Tak cukup alasan / lampirkan laporan kerosakan"
                    }
                    className="w-full px-3.5 py-2.5 border border-slate-300 rounded-xl text-sm text-slate-800 focus:ring-2 focus:ring-teal-500 focus:border-teal-500 outline-none"
                    autoFocus
                  />
                  {decisionError && (
                    <p className="text-xs font-semibold text-red-600 mt-1.5">
                      {decisionError}
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    onClick={closeDecisionModal}
                    variant="secondary"
                    disabled={Boolean(processingAssetId)}
                    className="flex-1 py-2.5"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant={decisionModal.action === "approve" ? "primary" : "danger"}
                    disabled={Boolean(processingAssetId)}
                    className="flex-1 py-2.5"
                  >
                    {processingAssetId
                      ? "Saving..."
                      : decisionModal.action === "approve"
                      ? "Confirm Approval"
                      : "Confirm Rejection"}
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        </div>
      )}

      {isSchoolModalOpen && (
        <AddSchoolModal
          onClose={() => setIsSchoolModalOpen(false)}
          refreshData={fetchSystemData}
        />
      )}

      {editingSchool && (
        <EditSchoolModal
          school={editingSchool}
          onClose={() => setEditingSchool(null)}
          refreshData={fetchSystemData}
        />
      )}

      {isStaffModalOpen && (
        <AddStaffModal
          schools={schools}
          onClose={() => setIsStaffModalOpen(false)}
          refreshData={fetchSystemData}
        />
      )}

      {editingStaff && (
        <EditStaffModal
          staff={editingStaff}
          schools={schools}
          onClose={() => setEditingStaff(null)}
          refreshData={fetchSystemData}
        />
      )}
    </div>
  );
}