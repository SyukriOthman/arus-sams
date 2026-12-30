import { useState } from "react";
import { supabase } from "../../supabaseClient";
import { createPortal } from "react-dom";
import Card from "../../components/ui/Card";
import Input from "../../components/ui/Input";
import Select from "../../components/ui/Select";
import Button from "../../components/ui/Button";
import { functionErrorMessage } from "../../utils/staffAccounts";
import { PASSWORD_HINT, cleanIc, cleanPhone, staffFormErrors } from "../../utils/staffForm";
import {
  UserPlusIcon,
  CheckCircleIcon,
  ArrowPathIcon,
  XMarkIcon,
  PhoneIcon,
  EnvelopeIcon,
  LockClosedIcon,
  IdentificationIcon,
} from "@heroicons/react/24/outline";

export default function AddStaffModal({ schools, onClose, refreshData }) {
  const [staffLoading, setStaffLoading] = useState(false);
  const [staffFormError, setStaffFormError] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newFullName, setNewFullName] = useState("");
  const [newIcNumber, setNewIcNumber] = useState("");
  const [newPhoneNo, setNewPhoneNo] = useState("");
  const [newRole, setNewRole] = useState("headmaster");
  const [selectedSchoolId, setSelectedSchoolId] = useState("");

  const errors = staffFormErrors({
    fullName: newFullName,
    email: newEmail,
    password: newPassword,
    icNumber: newIcNumber,
    phoneNo: newPhoneNo,
    role: newRole,
    schoolId: selectedSchoolId,
  });
  const isReady = Object.keys(errors).length === 0;
  // Show a field's error only after something is typed in it.
  const errorFor = (field, value) => (value ? errors[field] : undefined);

  const handleCreateStaff = async (e) => {
    e.preventDefault();
    setStaffFormError("");

    if (!isReady) return;

    setStaffLoading(true);

    const { error } = await supabase.functions.invoke("create-staff-user", {
      body: {
        email: newEmail.trim(),
        password: newPassword,
        fullName: newFullName.trim(),
        role: newRole,
        icNumber: cleanIc(newIcNumber),
        phoneNo: cleanPhone(newPhoneNo),
        schoolId: newRole === "superadmin" ? null : selectedSchoolId,
      },
    });

    setStaffLoading(false);

    if (error) {
      setStaffFormError("Registration Error: " + (await functionErrorMessage(error)));
    } else {
      refreshData();
      onClose();
    }
  };

  const roleOptions = [
    { value: "headmaster", label: "Headmaster (School Admin)" },
    { value: "standard_teacher", label: "Standard Teacher" },
    { value: "asset_teacher", label: "Asset Management Teacher" },
    { value: "superadmin", label: "Ministry (Super Admin)" },
  ];

  const schoolOptions = schools.map((school) => ({
    value: school.school_id,
    label: `${school.school_name} (${school.school_code})`,
  }));

  return createPortal(
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <Card
        accentBar
        className="w-full max-w-2xl relative fade-in max-h-[90vh] overflow-y-auto shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close modal"
          className="absolute right-4 top-5 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-xl transition-colors z-30 cursor-pointer"
        >
          <XMarkIcon className="w-6 h-6" />
        </button>

        <div className="p-6 sm:p-8">
          <div className="sticky top-0 bg-white z-20 pb-4 border-b border-slate-100 mb-6 -mt-2">
            <div className="flex items-center gap-3 mb-1.5">
              <div className="p-2.5 bg-teal-50 rounded-xl border border-teal-100">
                <UserPlusIcon className="w-7 h-7 text-teal-600" />
              </div>
              <div>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-800">
                  Create System User
                </h2>
                <p className="text-xs sm:text-sm text-slate-500">
                  Provision a new personnel account with specific access roles.
                </p>
              </div>
            </div>
          </div>

          {staffFormError && (
            <div className="mb-6 p-4 bg-red-50 border-l-4 border-red-500 rounded-r-xl text-red-700 text-sm font-bold">
              {staffFormError}
            </div>
          )}

          <form onSubmit={handleCreateStaff} className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <Input
                label="Full Name"
                type="text"
                required
                value={newFullName}
                onChange={(e) => setNewFullName(e.target.value)}
                placeholder="e.g. Ahmad bin Ali"
              />
              <Input
                label="IC Number"
                icon={IdentificationIcon}
                type="text"
                required
                value={newIcNumber}
                onChange={(e) => setNewIcNumber(e.target.value)}
                placeholder="e.g. 040813130993"
                hint="12 digits"
                error={errorFor("icNumber", newIcNumber)}
              />
              <Input
                label="Phone Number"
                icon={PhoneIcon}
                type="tel"
                required
                value={newPhoneNo}
                onChange={(e) => setNewPhoneNo(e.target.value)}
                placeholder="e.g. 0123456789"
                error={errorFor("phoneNo", newPhoneNo)}
              />
              <Select
                label="System Role"
                value={newRole}
                onChange={(e) => setNewRole(e.target.value)}
                options={roleOptions}
                required
              />
              {newRole !== "superadmin" && (
                <div className="md:col-span-2">
                  <Select
                    label="Assign to School"
                    value={selectedSchoolId}
                    onChange={(e) => setSelectedSchoolId(e.target.value)}
                    options={[
                      { value: "", label: "-- Select a School --" },
                      ...schoolOptions,
                    ]}
                    required
                  />
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <Input
                  label="Login Email"
                  icon={EnvelopeIcon}
                  type="email"
                  required
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="teacher@school.edu.my"
                  error={errorFor("email", newEmail)}
                />
                <Input
                  label="Temporary Password"
                  icon={LockClosedIcon}
                  type="text"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  hint={PASSWORD_HINT}
                  error={errorFor("password", newPassword)}
                  className="bg-red-50/30"
                />
              </div>
              <p className="mt-2 text-[10px] font-bold text-red-500 uppercase tracking-widest">
                High-Security Credentials
              </p>
            </div>

            <div className="sticky bottom-0 bg-white z-20 pt-4 pb-1 border-t border-slate-100 mt-6">
              {!isReady && (
                <p className="mb-3 text-sm text-slate-500 text-right">
                  Fill in every required field correctly to continue.
                </p>
              )}
              <div className="flex justify-end gap-3">
                <Button type="button" variant="secondary" onClick={onClose}>
                  Cancel
                </Button>
                <Button variant="primary" type="submit" disabled={staffLoading || !isReady}>
                  {staffLoading ? (
                    <>
                      <ArrowPathIcon className="w-5 h-5 animate-spin" />
                      Creating...
                    </>
                  ) : (
                    <>
                      <CheckCircleIcon className="w-5 h-5" />
                      Register User
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        </div>
      </Card>
    </div>,
    document.body
  );
}
