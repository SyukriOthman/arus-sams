import { useState, useEffect, useCallback } from "react";
import { supabase } from "../../supabaseClient";
import AdminStaffTable from "./AdminStaffTable";
import AdminAddStaffForm from "./AdminAddStaffForm";
import AdminEditStaffForm from "./AdminEditStaffForm";
import Button from "../../components/ui/Button";
import Card from "../../components/ui/Card";
import {
  ClipboardDocumentListIcon,
  UserPlusIcon,
  MapPinIcon,
  ArrowRightIcon,
  ExclamationTriangleIcon,
  CheckCircleIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

async function extractFunctionError(error, fallbackMessage) {
  let message = error?.message || fallbackMessage;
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
    // Keep fallback message if response body is not JSON
  }
  return { message, partialDelete };
}

async function querySchoolName(schoolId) {
  if (!schoolId) return null;
  const { data, error } = await supabase
    .from("schools")
    .select("school_name")
    .eq("school_id", schoolId)
    .single();
  return !error && data ? data.school_name : null;
}

async function queryStaffList(schoolId) {
  if (!schoolId) return null;
  const { data, error } = await supabase
    .from("staff")
    .select("*")
    .eq("school_id", schoolId)
    .order("full_name", { ascending: true });
  return !error && data ? data : null;
}

const AdminDashboard = ({ schoolId, onNavigate }) => {
  const [activeTab, setActiveTab] = useState("manage");
  const [staffList, setStaffList] = useState([]);
  const [schoolName, setSchoolName] = useState("");
  const [editingStaff, setEditingStaff] = useState(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleteSuccess, setDeleteSuccess] = useState("");

  const fetchStaffList = useCallback(async () => {
    const data = await queryStaffList(schoolId);
    if (data) setStaffList(data);
  }, [schoolId]);

  useEffect(() => {
    if (!schoolId) return;
    let cancelled = false;

    async function load() {
      const name = await querySchoolName(schoolId);
      if (!cancelled && name) setSchoolName(name);

      if (activeTab === "manage") {
        const staff = await queryStaffList(schoolId);
        if (!cancelled && staff) setStaffList(staff);
      }
    }

    load();

    return () => {
      cancelled = true;
    };
  }, [schoolId, activeTab]);

  useEffect(() => {
    if (!deleteSuccess) return;
    const timer = window.setTimeout(() => setDeleteSuccess(""), 4000);
    return () => window.clearTimeout(timer);
  }, [deleteSuccess]);

  const handleDeleteStaff = async (staffId, staffName) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to permanently delete ${staffName}'s access profile and login account?`
    );
    if (!confirmDelete) return;

    setDeleteError("");
    setDeleteSuccess("");

    const { data, error } = await supabase.functions.invoke("delete-staff-user", {
      body: { staff_id: staffId },
    });

    if (error || !data?.ok) {
      const { message, partialDelete } = await extractFunctionError(
        error,
        data?.error || "Failed to delete staff account."
      );
      setDeleteError(
        partialDelete
          ? `${message} (The staff profile row was removed, but the login account still exists.)`
          : message
      );
      if (partialDelete) {
        await fetchStaffList();
      }
      return;
    }

    setDeleteSuccess(`Permanently deleted ${staffName}'s staff profile and login account.`);
    await fetchStaffList();
  };

  const triggerEditMode = (staff) => {
    setEditingStaff(staff);
    setActiveTab("edit");
  };

  return (
    <div className="fade-in space-y-6 relative">
      {/* HEADER BANNER */}
      <Card className="p-4 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-800">
              School Management
            </h1>
            <p className="text-slate-500 text-sm mt-1">
              {schoolName || "Loading school details..."}
            </p>
          </div>
          
          {onNavigate && (
            <div className="flex items-center gap-3">
              <Button
                onClick={() => onNavigate("locations")}
                variant="secondary"
                className="px-4 py-2.5 text-sm"
              >
                <MapPinIcon className="w-5 h-5" />
                Location Manager
                <ArrowRightIcon className="w-4 h-4 ml-1" />
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* TAB NAVIGATION */}
      <div className="flex flex-wrap gap-6 sm:gap-8 border-b border-slate-200">
        <button
          onClick={() => setActiveTab("manage")}
          className={`flex items-center gap-2 pb-4 font-bold text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "manage"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900 border-b-4 border-transparent"
          }`}
        >
          <ClipboardDocumentListIcon className="w-6 h-6" />
          Master Staff List
        </button>
        <button
          onClick={() => setActiveTab("register")}
          className={`flex items-center gap-2 pb-4 font-bold text-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 ${
            activeTab === "register"
              ? "text-teal-700 border-b-4 border-teal-600"
              : "text-slate-600 hover:text-slate-900 border-b-4 border-transparent"
          }`}
        >
          <UserPlusIcon className="w-6 h-6" />
          Register New Staff
        </button>
      </div>

      {/* STATUS BANNERS */}
      {deleteError && (
        <div className="flex items-start justify-between gap-3 p-4 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm font-semibold">
          <div className="flex items-start gap-2.5">
            <ExclamationTriangleIcon className="w-5 h-5 text-red-500 shrink-0 mt-0.5" />
            <span>{deleteError}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteError("")}
            aria-label="Dismiss error"
            className="text-red-400 hover:text-red-600 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {deleteSuccess && (
        <div className="flex items-center justify-between gap-3 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-sm font-semibold">
          <div className="flex items-center gap-2.5">
            <CheckCircleIcon className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{deleteSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setDeleteSuccess("")}
            aria-label="Dismiss message"
            className="text-emerald-500 hover:text-emerald-700 cursor-pointer shrink-0"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      )}

      {/* COMPONENTS RENDERING */}
      <div className="pt-2">
        {activeTab === "manage" && (
          <AdminStaffTable 
            staffList={staffList} 
            onEdit={triggerEditMode} 
            onDelete={handleDeleteStaff} 
          />
        )}

        {activeTab === "register" && (
          <AdminAddStaffForm 
            schoolId={schoolId} 
            schoolName={schoolName}
            onSuccess={() => setActiveTab("manage")} 
          />
        )}

        {activeTab === "edit" && editingStaff && (
          <AdminEditStaffForm 
            staff={editingStaff} 
            onSuccess={() => setActiveTab("manage")} 
            onCancel={() => setActiveTab("manage")} 
          />
        )}
      </div>
    </div>
  );
};

export default AdminDashboard;