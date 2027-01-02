import { useState, useEffect } from "react";
import { supabase } from "../../supabaseClient";
import { fetchMyTelegramOnboardingStatus } from "../../hooks/useArusAuth";
import Button from "../../components/ui/Button";
import {
  CameraIcon,
  PencilSquareIcon,
  ArrowDownTrayIcon,
  ArrowRightOnRectangleIcon,
  LockClosedIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  XMarkIcon,
  ChevronDownIcon,
} from "@heroicons/react/24/outline";

const getPasswordStrength = (pwd) => {
  if (!pwd) return null;
  if (pwd.length < 8)
    return {
      label: "Too short",
      color: "text-red-500",
      bar: "bg-red-400",
      width: "w-1/4",
    };
  const hasUpper = /[A-Z]/.test(pwd);
  const hasNumber = /[0-9]/.test(pwd);
  const hasSpecial = /[^A-Za-z0-9]/.test(pwd);
  const score = [hasUpper, hasNumber, hasSpecial].filter(Boolean).length;
  if (score >= 2 && pwd.length >= 10)
    return {
      label: "Strong",
      color: "text-green-600",
      bar: "bg-green-500",
      width: "w-full",
    };
  if (score >= 1 || pwd.length >= 8)
    return {
      label: "Medium",
      color: "text-yellow-600",
      bar: "bg-yellow-400",
      width: "w-3/4",
    };
  return {
    label: "Weak",
    color: "text-orange-500",
    bar: "bg-orange-400",
    width: "w-1/2",
  };
};

const UserProfile = ({ session, onSessionUpdate, onSignOut }) => {
  const [profile, setProfile] = useState(null);
  const [schoolInfo, setSchoolInfo] = useState({ name: "", code: "" });
  const [telegramStatus, setTelegramStatus] = useState(null);
  const [loading, setLoading] = useState(true);

  // Avatar edit
  const [isEditing, setIsEditing] = useState(false);
  const [avatarFile, setAvatarFile] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  // Contact details edit (email + phone only; IC & assigned school stay locked)
  const [isEditingDetails, setIsEditingDetails] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [savingDetails, setSavingDetails] = useState(false);
  const [detailsError, setDetailsError] = useState(null);
  const [detailsNotice, setDetailsNotice] = useState(null);

  // Password change
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwLoading, setPwLoading] = useState(false);
  const [pwError, setPwError] = useState(null);
  const [pwSuccess, setPwSuccess] = useState(false);

  const sessionId = session?.id;

  useEffect(() => {
    if (!sessionId) return;

    let cancelled = false;

    const loadProfile = async () => {
      const [{ data: staffData, error: staffError }, tgStatus] =
        await Promise.all([
          supabase
            .from("staff")
            .select(
              "id, full_name, role, email, phone_no, ic_number, school_id, profile_pic",
            )
            .eq("id", sessionId)
            .single(),
          fetchMyTelegramOnboardingStatus(),
        ]);

      if (cancelled) return;

      setTelegramStatus(tgStatus);

      if (staffError) {
        console.error("Error fetching profile:", staffError.message);
        setLoading(false);
        return;
      }

      setProfile(staffData);
      setEmailInput(staffData.email || "");
      setPhoneInput(staffData.phone_no || "");

      if (staffData.school_id) {
        const { data: schoolData, error: schoolError } = await supabase
          .from("schools")
          .select("school_name, school_code")
          .eq("school_id", staffData.school_id)
          .single();

        if (cancelled) return;

        if (!schoolError && schoolData) {
          setSchoolInfo({
            name: schoolData.school_name,
            code: schoolData.school_code,
          });
        }
      }

      setLoading(false);
    };

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [sessionId]);

  const handleUpdateAvatar = async (e) => {
    e.preventDefault();
    if (!avatarFile) {
      alert("Please select a new image file first.");
      return;
    }
    setIsUploading(true);

    const MAX_FILE_SIZE = 2 * 1024 * 1024;
    const ALLOWED_TYPES = ["image/jpeg", "image/png"];
    if (
      !ALLOWED_TYPES.includes(avatarFile.type) ||
      avatarFile.size > MAX_FILE_SIZE
    ) {
      alert("Upload Blocked: Invalid format or size. Max 2MB JPG/PNG.");
      setIsUploading(false);
      return;
    }

    const fileExt = avatarFile.name.split(".").pop();
    const fileName = `${profile.ic_number}-update-${Date.now()}.${fileExt}`;
    const { error: uploadError } = await supabase.storage
      .from("avatar")
      .upload(fileName, avatarFile);

    if (uploadError) {
      alert("Image Upload Failed: " + uploadError.message);
      setIsUploading(false);
      return;
    }

    const { data: publicUrlData } = supabase.storage
      .from("avatar")
      .getPublicUrl(fileName);
    const finalProfilePicUrl = publicUrlData.publicUrl;

    const { error: updateError } = await supabase
      .from("staff")
      .update({ profile_pic: finalProfilePicUrl })
      .eq("id", profile.id);

    if (updateError) {
      alert("Database Update Failed: " + updateError.message);
    } else {
      setProfile({ ...profile, profile_pic: finalProfilePicUrl });
      if (onSessionUpdate) onSessionUpdate({ profile_pic: finalProfilePicUrl });
      setIsEditing(false);
      setAvatarFile(null);
    }
    setIsUploading(false);
  };

  const handleSaveDetails = async (e) => {
    e.preventDefault();
    setDetailsError(null);
    setDetailsNotice(null);

    const trimmedEmail = emailInput.trim();
    const cleanPhone = phoneInput.replace(/\s+/g, "");

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setDetailsError("Please enter a valid email address.");
      return;
    }
    if (!/^[0-9+-]{8,15}$/.test(cleanPhone)) {
      setDetailsError("Please enter a valid phone number.");
      return;
    }

    setSavingDetails(true);
    try {
      const emailChanged = trimmedEmail !== (profile.email || "");
      let authNotice = null;

      if (emailChanged) {
        const { error: authErr } = await supabase.auth.updateUser({
          email: trimmedEmail,
        });
        if (authErr) {
          authNotice =
            "Saved in profile, but Auth email update needs verification or admin support.";
        } else {
          authNotice =
            "Confirmation email sent to verify your new login address.";
        }
      }

      const { error: updateError } = await supabase
        .from("staff")
        .update({ email: trimmedEmail, phone_no: cleanPhone })
        .eq("id", profile.id);

      if (updateError) throw updateError;

      const updatedFields = { email: trimmedEmail, phone_no: cleanPhone };
      setProfile((prev) => ({ ...prev, ...updatedFields }));
      if (onSessionUpdate) onSessionUpdate(updatedFields);
      setIsEditingDetails(false);
      setDetailsNotice(authNotice || "Contact details updated.");
    } catch (err) {
      setDetailsError("Failed to update contact details: " + err.message);
    } finally {
      setSavingDetails(false);
    }
  };

  const cancelDetailsEdit = () => {
    setEmailInput(profile?.email || "");
    setPhoneInput(profile?.phone_no || "");
    setDetailsError(null);
    setIsEditingDetails(false);
  };

  const cancelAvatarEdit = () => {
    setIsEditing(false);
    setAvatarFile(null);
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPwError(null);

    if (newPassword.length < 8) {
      setPwError("New password must be at least 8 characters.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("New passwords do not match.");
      return;
    }

    setPwLoading(true);

    // Save new password using Supabase Auth
    const { error: updateError } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (updateError) {
      setPwError("Failed to update password: " + updateError.message);
    } else {
      setPwSuccess(true);
      setNewPassword("");
      setConfirmPassword("");
      setTimeout(() => {
        setPwSuccess(false);
        setShowPasswordSection(false);
      }, 2500);
    }
    setPwLoading(false);
  };

  const cancelPasswordChange = () => {
    setShowPasswordSection(false);
    setNewPassword("");
    setConfirmPassword("");
    setPwError(null);
    setPwSuccess(false);
  };

  const strength = getPasswordStrength(newPassword);
  const passwordsMatch =
    confirmPassword.length > 0 && newPassword === confirmPassword;
  const passwordsMismatch =
    confirmPassword.length > 0 && newPassword !== confirmPassword;

  if (loading)
    return <div className="p-8 text-slate-500">Loading your profile...</div>;
  if (!profile)
    return (
      <div className="p-8 text-red-500">
        Error: Could not load profile data.
      </div>
    );

  return (
    <div className="max-w-3xl mx-auto space-y-6 fade-in">
      {/* ── MAIN PROFILE CARD ── */}
      <div className="bg-white p-8 rounded-xl shadow border border-slate-200">
        {/* Header */}
        <div className="flex flex-wrap justify-between items-center gap-3 mb-6 border-b border-slate-100 pb-4">
          <h2 className="text-2xl font-bold text-slate-800">
            My Personal Profile
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {!isEditingDetails && (
              <button
                type="button"
                onClick={() => {
                  setDetailsError(null);
                  setDetailsNotice(null);
                  setIsEditing(false);
                  setIsEditingDetails(true);
                }}
                className="inline-flex items-center gap-1.5 bg-teal-50 text-teal-700 hover:bg-teal-100 px-4 py-2 rounded-lg font-bold text-sm transition-colors border border-teal-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <PencilSquareIcon className="w-4 h-4 shrink-0" />
                <span>Edit Details</span>
              </button>
            )}
            {typeof onSignOut === "function" && (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 bg-white text-rose-600 hover:bg-rose-50 hover:border-rose-300 px-4 py-2 rounded-lg font-bold text-sm transition-colors border border-rose-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
              >
                <ArrowRightOnRectangleIcon className="w-4 h-4 shrink-0" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Avatar + Name */}
        <div className="flex items-center space-x-6 mb-8">
          <div className="relative shrink-0">
            {profile.profile_pic ? (
              <img
                src={profile.profile_pic}
                alt="Profile"
                className="w-24 h-24 rounded-full object-cover border-4 border-slate-100 shadow-sm"
              />
            ) : (
              <div className="w-24 h-24 rounded-full bg-teal-100 flex items-center justify-center text-teal-600 font-bold text-4xl border-4 border-slate-100 shadow-sm">
                {profile.full_name.charAt(0).toUpperCase()}
              </div>
            )}
            {!isEditing && (
              <button
                type="button"
                onClick={() => {
                  setIsEditingDetails(false);
                  setIsEditing(true);
                }}
                title="Change profile picture"
                aria-label="Change profile picture"
                className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-700 border border-slate-200 ring-2 ring-white shadow-xs inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
              >
                <CameraIcon className="w-4 h-4 shrink-0" />
              </button>
            )}
          </div>
          <div className="flex-1">
            <h3 className="text-3xl font-bold text-slate-800">
              {profile.full_name}
            </h3>
            <span
              className={`inline-block mt-2 px-3 py-1 rounded-full text-xs font-bold capitalize
              ${
                profile.role === "superadmin"
                  ? "bg-purple-100 text-purple-700"
                  : profile.role === "headmaster"
                    ? "bg-amber-100 text-amber-700"
                    : "bg-teal-100 text-teal-700"
              }`}
            >
              {profile.role.replace("_", " ")}
            </span>
          </div>
        </div>

        {/* Avatar upload form */}
        {isEditing && (
          <form
            onSubmit={handleUpdateAvatar}
            className="mb-8 bg-slate-50 p-6 rounded-lg border border-slate-200"
          >
            <h4 className="text-sm font-bold text-slate-700 mb-3 uppercase tracking-wider">
              Upload New Profile Picture
            </h4>
            <input
              type="file"
              accept="image/jpeg, image/png"
              onChange={(e) => setAvatarFile(e.target.files[0])}
              className="block w-full text-sm text-slate-500 file:mr-4 file:py-2 file:px-4 file:rounded-md file:border-0 file:text-sm file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 mb-4 border border-slate-300 p-2 rounded bg-white"
              required
            />
            <div className="flex gap-3">
              <Button
                type="button"
                variant="cancel"
                className="w-1/3"
                disabled={isUploading}
                onClick={cancelAvatarEdit}
              >
                Cancel
              </Button>
              <button
                type="submit"
                className="w-2/3 inline-flex items-center justify-center gap-1.5 bg-teal-600 text-white font-bold py-2.5 rounded-xl hover:bg-teal-700 transition-colors shadow-md disabled:opacity-50"
                disabled={isUploading}
              >
                <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                <span>{isUploading ? "Uploading..." : "Save Picture"}</span>
              </button>
            </div>
          </form>
        )}

        {detailsNotice && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-sm">
            <CheckIcon className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{detailsNotice}</span>
          </div>
        )}

        {detailsError && (
          <div className="mb-4 flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-red-600" />
            <span>{detailsError}</span>
          </div>
        )}

        {/* Info grid (or editable Email & Phone) */}
        {isEditingDetails ? (
          <form onSubmit={handleSaveDetails} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-slate-50 p-4 rounded-lg border border-teal-200">
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5 tracking-wider">
                  Email Address
                </label>
                <input
                  type="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="bg-slate-50 p-4 rounded-lg border border-teal-200">
                <label className="block text-xs font-bold text-slate-500 uppercase mb-1.5 tracking-wider">
                  Phone Number
                </label>
                <input
                  type="tel"
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  required
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-lg text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-500"
                />
              </div>

              <div className="bg-slate-100/80 p-4 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    IC Number
                  </p>
                  <LockClosedIcon className="w-3.5 h-3.5 text-slate-500" />
                </div>
                <p className="text-slate-600 font-mono">{profile.ic_number}</p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Locked — managed by admin
                </p>
              </div>

              <div className="bg-slate-100/80 p-4 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Assigned Institution
                  </p>
                  <LockClosedIcon className="w-3.5 h-3.5 text-slate-500" />
                </div>
                <p className="text-slate-600 font-medium">
                  {profile.school_id
                    ? `${schoolInfo.name || "Loading..."} (${schoolInfo.code || "..."})`
                    : "Ministry Level (Superadmin)"}
                </p>
                <p className="text-[11px] text-slate-500 mt-1">
                  Locked — tenant assignment
                </p>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              <Button
                type="button"
                variant="cancel"
                className="w-1/3"
                disabled={savingDetails}
                onClick={cancelDetailsEdit}
              >
                Cancel
              </Button>
              <button
                type="submit"
                disabled={savingDetails}
                className="w-2/3 inline-flex items-center justify-center gap-1.5 bg-teal-600 text-white font-bold py-2.5 rounded-xl hover:bg-teal-700 transition-colors shadow-md disabled:opacity-50"
              >
                <ArrowDownTrayIcon className="w-4 h-4 shrink-0" />
                <span>
                  {savingDetails ? "Saving..." : "Save Contact Details"}
                </span>
              </button>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
              <p className="text-xs font-bold text-slate-600 uppercase mb-1 tracking-wider">
                Email Address
              </p>
              <p className="text-slate-800 font-medium">{profile.email}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
              <p className="text-xs font-bold text-slate-600 uppercase mb-1 tracking-wider">
                Phone Number
              </p>
              <p className="text-slate-800 font-medium">{profile.phone_no}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  IC Number
                </p>
                <LockClosedIcon className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <p className="text-slate-800 font-mono">{profile.ic_number}</p>
            </div>
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100">
              <div className="flex items-center justify-between mb-1">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Assigned Institution
                </p>
                <LockClosedIcon className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <p className="text-slate-800 font-medium">
                {profile.school_id
                  ? `${schoolInfo.name || "Loading..."} (${schoolInfo.code || "..."})`
                  : "Ministry Level (Superadmin)"}
              </p>
            </div>
            <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 sm:col-span-2">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                  Telegram Alerts
                </p>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      telegramStatus?.telegram_linked
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {telegramStatus?.telegram_linked ? "Linked" : "Not Linked"}
                  </span>
                  <LockClosedIcon className="w-3.5 h-3.5 text-slate-500" />
                </div>
              </div>
              {telegramStatus?.telegram_linked ? (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
                  <span
                    className={
                      telegramStatus.telegram_username
                        ? "text-slate-800 font-semibold"
                        : "text-slate-700 font-medium"
                    }
                  >
                    {telegramStatus.telegram_username
                      ? `@${String(telegramStatus.telegram_username).replace(/^@+/, "")}`
                      : "Linked via Telegram"}
                  </span>
                  {telegramStatus.telegram_chat_id_masked && (
                    <span className="text-slate-600 text-xs font-mono tabular-nums-ops">
                      Chat ID: {telegramStatus.telegram_chat_id_masked}
                    </span>
                  )}
                  <span className="text-xs font-medium text-slate-600">
                    Alerts: {telegramStatus.alert_opt_in ? "On" : "Off"}
                  </span>
                </div>
              ) : (
                <p className="text-sm text-slate-500">
                  Not linked to a Telegram account.
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* ── PASSWORD CHANGE CARD ── */}
      <div className="bg-white rounded-xl shadow border border-slate-200 overflow-hidden">
        <button
          type="button"
          onClick={() =>
            showPasswordSection
              ? cancelPasswordChange()
              : setShowPasswordSection(true)
          }
          className="w-full flex items-center justify-between px-8 py-5 hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-slate-100 flex items-center justify-center text-slate-600">
              <LockClosedIcon className="w-5 h-5" />
            </div>
            <div className="text-left">
              <p className="font-bold text-slate-800">Change Password</p>
              <p className="text-xs text-slate-500 mt-0.5">
                Update your account access password
              </p>
            </div>
          </div>
          <ChevronDownIcon
            className={`w-4 h-4 text-slate-500 transition-transform duration-200 ${showPasswordSection ? "rotate-180" : ""}`}
          />
        </button>

        {showPasswordSection && (
          <div className="px-8 pb-8 border-t border-slate-100">
            {pwSuccess ? (
              <div className="mt-6 flex flex-col items-center justify-center py-8 gap-3">
                <div className="w-16 h-16 rounded-full bg-green-100 flex items-center justify-center text-green-600">
                  <CheckIcon className="w-8 h-8" />
                </div>
                <p className="font-bold text-green-700 text-lg">
                  Password Updated!
                </p>
                <p className="text-sm text-slate-500">
                  Your new password is now active.
                </p>
              </div>
            ) : (
              <form onSubmit={handleChangePassword} className="mt-6 space-y-5">
                {pwError && (
                  <div className="flex items-center gap-2 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                    <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-red-600" />
                    <span>{pwError}</span>
                  </div>
                )}

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showNew ? "text" : "password"}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      placeholder="Enter new password"
                      className="w-full px-4 py-2.5 pr-12 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-teal-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNew(!showNew)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 text-xs font-bold select-none"
                    >
                      {showNew ? "HIDE" : "SHOW"}
                    </button>
                  </div>

                  {newPassword.length > 0 && strength && (
                    <div className="mt-2 space-y-1">
                      <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${strength.bar} ${strength.width}`}
                        />
                      </div>
                      <p className={`text-xs font-semibold ${strength.color}`}>
                        Strength: {strength.label}
                      </p>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-sm font-bold text-slate-700 mb-1.5">
                    Confirm New Password
                  </label>
                  <div className="relative">
                    <input
                      type={showConfirm ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      placeholder="Re-enter new password"
                      className={`w-full px-4 py-2.5 pr-12 border rounded-lg text-sm focus:outline-none focus:ring-2 transition-colors
                        ${
                          passwordsMatch
                            ? "border-green-400 focus:ring-green-400"
                            : passwordsMismatch
                              ? "border-red-400 focus:ring-red-400"
                              : "border-slate-300 focus:ring-teal-500"
                        }`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm(!showConfirm)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-800 text-xs font-bold select-none"
                    >
                      {showConfirm ? "HIDE" : "SHOW"}
                    </button>
                  </div>
                  {passwordsMatch && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-green-600 font-semibold">
                      <CheckIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Passwords match</span>
                    </p>
                  )}
                  {passwordsMismatch && (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-xs text-red-500 font-semibold">
                      <XMarkIcon className="w-3.5 h-3.5 shrink-0" />
                      <span>Passwords do not match</span>
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-2">
                  <Button
                    type="button"
                    variant="cancel"
                    className="w-1/3"
                    onClick={cancelPasswordChange}
                  >
                    Cancel
                  </Button>
                  <button
                    type="submit"
                    disabled={pwLoading || !passwordsMatch}
                    className="w-2/3 inline-flex items-center justify-center gap-1.5 py-2.5 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-sm font-bold shadow transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <LockClosedIcon className="w-4 h-4 shrink-0" />
                    <span>{pwLoading ? "Updating..." : "Update Password"}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default UserProfile;