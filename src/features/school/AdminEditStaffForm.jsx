import { useState } from "react";
import { supabase } from "../../supabaseClient";
import Card from "../../components/ui/Card";
import Input from "../../components/ui/Input";
import Select from "../../components/ui/Select";
import Button from "../../components/ui/Button";
import { XMarkIcon } from "@heroicons/react/24/outline";

export default function AdminEditStaffForm({ staff, onSuccess, onCancel }) {
  // Initialize local state with the passed-in staff prop
  const [formData, setFormData] = useState({
    full_name: staff.full_name || "",
    email: staff.email || "",
    phone_no: staff.phone_no || "",
    role: staff.role || "standard_teacher"
  });

  const handleUpdateStaff = async (e) => {
    e.preventDefault();

    const { error } = await supabase
      .from("staff")
      .update(formData)
      .eq("id", staff.id);

    if (error) {
      alert("Update Failed: " + error.message);
    } else {
      alert("Staff Profile Updated Successfully!");
      onSuccess(); // Tells parent to switch tabs and refresh
    }
  };

  const roleOptions = [
    { value: "standard_teacher", label: "Standard Classroom Teacher" },
    { value: "asset_teacher", label: "Authorized Asset Field Teacher" }
  ];

  return (
    <Card className="p-6 md:p-8 border-t-4 border-t-teal-600 fade-in max-w-2xl">
      <div className="flex justify-between items-start gap-4 mb-6">
        <div>
          <h2 className="text-xl md:text-2xl font-bold text-slate-800">
            Update Profile: {staff.full_name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            Modify staff workspace scope and contact details.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel editing"
          title="Cancel editing"
          className="p-1.5 rounded-md text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
        >
          <XMarkIcon className="w-5 h-5" />
        </button>
      </div>

      <form onSubmit={handleUpdateStaff} className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Full Name"
            type="text"
            value={formData.full_name}
            onChange={(e) => setFormData({ ...formData, full_name: e.target.value })}
            required
          />
          <Select
            label="Workspace Scope"
            value={formData.role}
            onChange={(e) => setFormData({ ...formData, role: e.target.value })}
            options={roleOptions}
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Input
            label="Official Email"
            type="email"
            value={formData.email}
            onChange={(e) => setFormData({ ...formData, email: e.target.value })}
            required
          />
          <Input
            label="Phone Number"
            type="tel"
            value={formData.phone_no}
            onChange={(e) => setFormData({ ...formData, phone_no: e.target.value })}
            required
          />
        </div>

        <div className="flex flex-col sm:flex-row gap-3 pt-4 border-t border-slate-100">
          <Button type="button" variant="secondary" onClick={onCancel} className="sm:w-1/3">
            Cancel
          </Button>
          <Button type="submit" variant="primary" className="sm:w-2/3">
            Save Profile Updates
          </Button>
        </div>
      </form>
    </Card>
  );
}