import { useState, useEffect, useCallback } from "react";
import { supabase } from "../supabaseClient";
import {
  ArrowUpTrayIcon,
  BuildingOfficeIcon,
  BuildingOffice2Icon,
  CameraIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  PencilSquareIcon,
  MapPinIcon,
  PhoneIcon,
  GlobeAltIcon,
  ArchiveBoxIcon,
  QrCodeIcon,
  SignalIcon,
  UsersIcon,
  ArrowRightIcon,
  ShieldExclamationIcon,
} from "@heroicons/react/24/outline";
import {
  SCHOOL_LOGO_BUCKET,
  validateSchoolLogoFile,
  buildSchoolLogoPath,
  extractSchoolLogoStoragePath,
} from "../utils/schoolLogo";
import Card from "./ui/Card";
import Button from "./ui/Button";
import Badge from "./ui/Badge";
import Input from "./ui/Input";
import Select from "./ui/Select";
import Textarea from "./ui/Textarea";

const MALAYSIA_STATES = [
  { state: "Johor", ptj: "JPNJ" },
  { state: "Kedah", ptj: "JPNKD" },
  { state: "Kelantan", ptj: "JPNK" },
  { state: "Melaka", ptj: "JPNM" },
  { state: "Negeri Sembilan", ptj: "JPNNS" },
  { state: "Pahang", ptj: "JPNPH" },
  { state: "Perak", ptj: "JPNPK" },
  { state: "Perlis", ptj: "JPNPLS" },
  { state: "Pulau Pinang", ptj: "JPNPP" },
  { state: "Sabah", ptj: "JPNSB" },
  { state: "Sarawak", ptj: "JPNSAR" },
  { state: "Selangor", ptj: "JPNSEL" },
  { state: "Terengganu", ptj: "JPNT" },
  { state: "W.P. Kuala Lumpur", ptj: "JPNWPKL" },
  { state: "W.P. Labuan", ptj: "JPNWPL" },
  { state: "W.P. Putrajaya", ptj: "JPNWPP" },
];

const EMPTY_SCHOOL = {
  school_code: "",
  school_name: "",
  address_line: "",
  postcode: "",
  city: "",
  state: "",
  ptj_code: "",
  latitude: "",
  longitude: "",
  contact_no: "",
  logo_url: "",
};

const EMPTY_OVERVIEW = {
  totalAssets: 0,
  pendingAuditCount: 0,
  totalLocations: 0,
  blockCount: 0,
  floorCount: 0,
  roomCount: 0,
  linkedStationsCount: 0,
  headmasters: [],
  assetTeachers: [],
};

async function fetchSchoolOverview(schoolId) {
  if (!schoolId) return EMPTY_OVERVIEW;

  const [assetsRes, locsRes, stationsRes, staffRes] = await Promise.all([
    supabase
      .from("assets")
      .select("asset_id, status")
      .eq("school_id", schoolId),
    supabase
      .from("locations")
      .select("location_id, location_type")
      .eq("school_id", schoolId),
    supabase
      .from("school_station")
      .select("priority", { count: "exact", head: true })
      .eq("school_id", schoolId),
    supabase
      .from("staff")
      .select("id, full_name, role, email, phone_no")
      .eq("school_id", schoolId)
      .order("full_name", { ascending: true }),
  ]);

  const assets = !assetsRes.error && assetsRes.data ? assetsRes.data : [];
  const locations = !locsRes.error && locsRes.data ? locsRes.data : [];
  const staff = !staffRes.error && staffRes.data ? staffRes.data : [];

  const pendingAuditCount = assets.filter(
    (a) => a.status === "Audit Requested",
  ).length;
  const blockCount = locations.filter(
    (l) => l.location_type === "block",
  ).length;
  const floorCount = locations.filter(
    (l) => l.location_type === "floor",
  ).length;
  const roomCount = locations.filter((l) => l.location_type === "room").length;

  const normalizeStaffRole = (r) => (r || "").toLowerCase().trim();
  const headmasters = staff.filter(
    (s) => normalizeStaffRole(s.role) === "headmaster",
  );
  const assetTeachers = staff.filter(
    (s) => normalizeStaffRole(s.role) === "asset_teacher",
  );

  return {
    totalAssets: assets.length,
    pendingAuditCount,
    totalLocations: locations.length,
    blockCount,
    floorCount,
    roomCount,
    linkedStationsCount:
      !stationsRes.error && typeof stationsRes.count === "number"
        ? stationsRes.count
        : 0,
    headmasters,
    assetTeachers,
  };
}

const SchoolProfile = ({ school_id, userRole, navigate }) => {
  const [school, setSchool] = useState(EMPTY_SCHOOL);
  const [overview, setOverview] = useState(EMPTY_OVERVIEW);
  const [loading, setLoading] = useState(Boolean(school_id));
  const [isEditing, setIsEditing] = useState(false);

  // Headmaster-only school logo upload state
  const [isEditingLogo, setIsEditingLogo] = useState(false);
  const [logoFile, setLogoFile] = useState(null);
  const [logoPreviewUrl, setLogoPreviewUrl] = useState("");
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState(null);
  const [logoNotice, setLogoNotice] = useState(null);
  const [logoLoadError, setLogoLoadError] = useState(false);

  const normalizedRole = (userRole || "").toLowerCase().trim();
  const canEdit =
    normalizedRole === "superadmin" || normalizedRole === "headmaster";
  const canUploadLogo = normalizedRole === "headmaster" && Boolean(school_id);
  const canViewAssetsByLocation =
    normalizedRole === "superadmin" ||
    normalizedRole === "headmaster" ||
    normalizedRole === "asset_teacher";

  useEffect(() => {
    return () => {
      if (logoPreviewUrl) {
        URL.revokeObjectURL(logoPreviewUrl);
      }
    };
  }, [logoPreviewUrl]);

  const fetchSchoolData = useCallback(async () => {
    if (!school_id) return;

    const { data, error } = await supabase
      .from("schools")
      .select("*")
      .eq("school_id", school_id)
      .single();

    if (error) {
      console.error("Supabase Fetch Error:", error.message);
      return;
    }

    if (data) {
      setSchool({
        school_code: data.school_code || "",
        school_name: data.school_name || "",
        address_line: data.address_line || "",
        postcode: data.postcode || "",
        city: data.city || "",
        state: data.state || "",
        ptj_code: data.ptj_code || "",
        latitude: data.latitude ?? "",
        longitude: data.longitude ?? "",
        contact_no: data.contact_no || "",
        logo_url: data.logo_url || "",
      });
      setLogoLoadError(false);
    }
  }, [school_id]);

  useEffect(() => {
    if (!school_id) return;

    let cancelled = false;

    const loadInitial = async () => {
      const [schoolRes, overviewData] = await Promise.all([
        supabase
          .from("schools")
          .select("*")
          .eq("school_id", school_id)
          .single(),
        fetchSchoolOverview(school_id),
      ]);

      if (cancelled) return;

      if (schoolRes.error) {
        console.error("Supabase Fetch Error:", schoolRes.error.message);
      } else if (schoolRes.data) {
        const data = schoolRes.data;
        setSchool({
          school_code: data.school_code || "",
          school_name: data.school_name || "",
          address_line: data.address_line || "",
          postcode: data.postcode || "",
          city: data.city || "",
          state: data.state || "",
          ptj_code: data.ptj_code || "",
          latitude: data.latitude ?? "",
          longitude: data.longitude ?? "",
          contact_no: data.contact_no || "",
          logo_url: data.logo_url || "",
        });
        setLogoLoadError(false);
      }

      setOverview(overviewData);
      setLoading(false);
    };

    void loadInitial();

    return () => {
      cancelled = true;
    };
  }, [school_id]);

  const handleStateChange = (e) => {
    const selected = e.target.value;
    const match = MALAYSIA_STATES.find((s) => s.state === selected);
    setSchool({
      ...school,
      state: selected,
      ptj_code: match ? match.ptj : "",
    });
  };

  const handleCancelEdit = async () => {
    setIsEditing(false);
    await fetchSchoolData();
  };

  const resetLogoEditor = () => {
    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
    }
    setIsEditingLogo(false);
    setLogoFile(null);
    setLogoPreviewUrl("");
    setLogoError(null);
  };

  const handleLogoFileChange = (e) => {
    const selected = e.target.files?.[0] || null;
    setLogoNotice(null);

    if (logoPreviewUrl) {
      URL.revokeObjectURL(logoPreviewUrl);
      setLogoPreviewUrl("");
    }

    if (!selected) {
      setLogoFile(null);
      setLogoError(null);
      return;
    }

    const validation = validateSchoolLogoFile(selected);
    if (!validation.ok) {
      setLogoFile(null);
      setLogoError(validation.error);
      return;
    }

    setLogoError(null);
    setLogoFile(selected);
    setLogoPreviewUrl(URL.createObjectURL(selected));
  };

  const handleUploadLogo = async (e) => {
    e.preventDefault();
    if (!canUploadLogo) return;

    setLogoNotice(null);
    const validation = validateSchoolLogoFile(logoFile);
    if (!validation.ok) {
      setLogoError(validation.error);
      return;
    }

    setIsUploadingLogo(true);
    setLogoError(null);

    const previousPath = extractSchoolLogoStoragePath(school.logo_url);

    try {
      const filePath = buildSchoolLogoPath(school_id, logoFile.name);

      const { error: uploadError } = await supabase.storage
        .from(SCHOOL_LOGO_BUCKET)
        .upload(filePath, logoFile, {
          contentType: logoFile.type,
          cacheControl: "3600",
          upsert: false,
        });

      if (uploadError) {
        throw new Error(`Image upload failed: ${uploadError.message}`);
      }

      const { data: publicUrlData } = supabase.storage
        .from(SCHOOL_LOGO_BUCKET)
        .getPublicUrl(filePath);
      const nextLogoUrl = publicUrlData.publicUrl;

      const { error: updateError } = await supabase
        .from("schools")
        .update({ logo_url: nextLogoUrl })
        .eq("school_id", school_id);

      if (updateError) {
        await supabase.storage
          .from(SCHOOL_LOGO_BUCKET)
          .remove([filePath])
          .catch(() => {});
        throw new Error(`Failed to save school logo: ${updateError.message}`);
      }

      setSchool((prev) => ({ ...prev, logo_url: nextLogoUrl }));
      setLogoLoadError(false);
      resetLogoEditor();
      setLogoNotice("School logo updated.");

      if (previousPath && previousPath !== filePath) {
        await supabase.storage
          .from(SCHOOL_LOGO_BUCKET)
          .remove([previousPath])
          .catch(() => {});
      }
    } catch (err) {
      setLogoError(err.message || "Could not update school logo.");
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleUpdate = async (e) => {
    e.preventDefault();

    const latValue =
      school.latitude === "" ? null : parseFloat(school.latitude);
    const lonValue =
      school.longitude === "" ? null : parseFloat(school.longitude);

    const { error } = await supabase
      .from("schools")
      .update({
        school_code: school.school_code,
        school_name: school.school_name,
        address_line: school.address_line,
        postcode: school.postcode,
        city: school.city,
        state: school.state,
        ptj_code: school.ptj_code,
        latitude: latValue,
        longitude: lonValue,
        contact_no: school.contact_no,
      })
      .eq("school_id", school_id);

    if (error) {
      alert("Update Failed: " + error.message);
      console.error("Update Error:", error);
    } else {
      if (latValue && lonValue) {
        await supabase.rpc("assign_nearest_stations", {
          p_school_id: school_id,
        });
      }

      alert("School Profile Updated Successfully!");
      setIsEditing(false);
      const refreshedOverview = await fetchSchoolOverview(school_id);
      setOverview(refreshedOverview);
    }
  };

  if (loading)
    return <div className="p-8 text-slate-500">Loading profile data...</div>;

  return (
    <div className="fade-in space-y-6 relative max-w-7xl mx-auto pb-16">
      {/* Header bar */}
      <Card className="p-4 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-slate-800">
              School Profile
            </h1>
            <p className="text-slate-500 text-sm mt-1">
              Manage institutional identity, geographic coordinates, and contact
              information.
            </p>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">
        {/* Left Column: School Identity */}
        <div className="lg:col-span-1">
          <Card className="p-8 text-center h-full flex flex-col justify-center items-center overflow-hidden border-slate-200 border-t-4 border-t-teal-600">
            <div className="relative mb-5 shrink-0">
              {logoPreviewUrl || (school.logo_url && !logoLoadError) ? (
                <img
                  src={logoPreviewUrl || school.logo_url}
                  alt={`${school.school_name || "School"} logo`}
                  onError={() => {
                    if (!logoPreviewUrl) setLogoLoadError(true);
                  }}
                  className="w-24 h-24 rounded-full object-cover border-4 border-slate-100 bg-white shadow-sm"
                />
              ) : (
                <div className="inline-flex items-center justify-center w-24 h-24 rounded-full bg-teal-50 border-4 border-slate-100 shadow-sm">
                  <BuildingOfficeIcon className="w-10 h-10 text-teal-600" />
                </div>
              )}

              {canUploadLogo && !isEditingLogo && (
                <button
                  type="button"
                  onClick={() => {
                    setLogoNotice(null);
                    setLogoError(null);
                    setIsEditingLogo(true);
                  }}
                  title="Change school logo"
                  aria-label="Change school logo"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-white text-slate-600 hover:bg-teal-50 hover:text-teal-700 border border-slate-200 ring-2 ring-white shadow-xs inline-flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                >
                  <CameraIcon className="w-4 h-4 shrink-0" />
                </button>
              )}
            </div>

            {logoNotice && (
              <div className="w-full mb-4 flex items-center justify-center gap-1.5 p-2.5 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800 text-xs font-medium">
                <CheckIcon className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{logoNotice}</span>
              </div>
            )}

            {logoError && !isEditingLogo && (
              <div className="w-full mb-4 flex items-center justify-center gap-1.5 p-2.5 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs font-medium">
                <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-red-600" />
                <span>{logoError}</span>
              </div>
            )}

            {canUploadLogo && isEditingLogo && (
              <form
                onSubmit={handleUploadLogo}
                className="w-full mb-5 p-4 bg-slate-50 border border-slate-200 rounded-lg text-left space-y-3"
              >
                <p className="text-xs font-bold uppercase tracking-wider text-slate-600">
                  Update School Logo
                </p>
                <input
                  type="file"
                  accept="image/png, image/jpeg, image/webp"
                  onChange={handleLogoFileChange}
                  disabled={isUploadingLogo}
                  className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-teal-50 file:text-teal-700 hover:file:bg-teal-100 border border-slate-300 p-1.5 rounded bg-white disabled:opacity-50"
                />
                <p className="text-[11px] text-slate-500">
                  PNG, JPG, or WebP · Max 2 MB
                </p>
                {logoError && (
                  <div className="flex items-start gap-1.5 p-2 bg-red-50 border border-red-200 rounded-md text-red-700 text-xs">
                    <ExclamationTriangleIcon className="w-4 h-4 shrink-0 text-red-600 mt-0.5" />
                    <span>{logoError}</span>
                  </div>
                )}
                <div className="flex items-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="cancel"
                    size="sm"
                    className="flex-1"
                    disabled={isUploadingLogo}
                    onClick={resetLogoEditor}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    size="sm"
                    className="flex-1"
                    disabled={isUploadingLogo || !logoFile}
                  >
                    <ArrowUpTrayIcon className="w-3.5 h-3.5 shrink-0" />
                    <span>{isUploadingLogo ? "Uploading..." : "Save Logo"}</span>
                  </Button>
                </div>
              </form>
            )}

            <h2 className="text-2xl font-bold text-slate-900 mb-2">
              {school.school_name || "School Name"}
            </h2>
            <p className="text-slate-500 font-medium mb-6">
              {school.school_code || "Code Pending"}
            </p>
            <div className="flex flex-wrap justify-center gap-2 mt-auto">
              <Badge variant="brand">{school.state || "No State"}</Badge>
              {school.ptj_code && (
                <Badge variant="neutral">PTJ: {school.ptj_code}</Badge>
              )}
            </div>
          </Card>
        </div>

        {/* Right Column: Information / Edit Form */}
        <div className="lg:col-span-2">
          <Card className="h-full flex flex-col overflow-hidden border-slate-200 border-t-4 border-t-teal-600">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center shrink-0">
              <h2 className="text-lg font-bold text-slate-800">
                {isEditing ? "Edit School Details" : "School Information"}
              </h2>
              {canEdit && !isEditing && (
                <Button variant="secondary" onClick={() => setIsEditing(true)}>
                  <PencilSquareIcon className="w-4 h-4 mr-2" />
                  Edit Details
                </Button>
              )}
            </div>

            <div className="p-6 flex-grow">
              {!isEditing ? (
                <div className="space-y-8">
                  <div className="flex gap-4">
                    <div className="mt-1">
                      <div className="p-2 bg-slate-50 rounded-lg">
                        <MapPinIcon className="w-5 h-5 text-slate-500" />
                      </div>
                    </div>
                    <div>
                      <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                        Official Address
                      </p>
                      <div className="text-slate-800">
                        {school.address_line ? (
                          <>
                            <p className="font-medium text-lg">
                              {school.address_line}
                            </p>
                            <p className="text-slate-600">
                              {school.postcode} {school.city}, {school.state}
                            </p>
                          </>
                        ) : (
                          <p className="italic text-slate-500">Not specified</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    <div className="flex gap-4">
                      <div className="mt-1">
                        <div className="p-2 bg-slate-50 rounded-lg">
                          <GlobeAltIcon className="w-5 h-5 text-slate-500" />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                          Geographic Coordinates
                        </p>
                        <div className="text-slate-800 font-mono tabular-nums-ops text-sm">
                          {school.latitude !== "" && school.longitude !== "" ? (
                            <p>
                              {school.latitude}, {school.longitude}
                            </p>
                          ) : (
                            <p className="italic text-slate-500">
                              Not specified
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex gap-4">
                      <div className="mt-1">
                        <div className="p-2 bg-slate-50 rounded-lg">
                          <PhoneIcon className="w-5 h-5 text-slate-500" />
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold text-slate-600 uppercase tracking-wider mb-1">
                          Contact Number
                        </p>
                        <p className="text-slate-800 font-medium tabular-nums-ops text-lg">
                          {school.contact_no || (
                            <span className="italic text-slate-500 font-normal">
                              Not specified
                            </span>
                          )}
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleUpdate} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                      label="School Code"
                      required
                      value={school.school_code}
                      onChange={(e) =>
                        setSchool({ ...school, school_code: e.target.value })
                      }
                    />
                    <div className="md:col-span-2">
                      <Input
                        label="School Name"
                        required
                        value={school.school_name}
                        onChange={(e) =>
                          setSchool({ ...school, school_name: e.target.value })
                        }
                      />
                    </div>
                  </div>

                  <Textarea
                    label="Address Line 1"
                    required
                    rows={2}
                    value={school.address_line}
                    onChange={(e) =>
                      setSchool({ ...school, address_line: e.target.value })
                    }
                  />

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                      label="Postcode"
                      required
                      value={school.postcode}
                      onChange={(e) =>
                        setSchool({ ...school, postcode: e.target.value })
                      }
                    />
                    <Input
                      label="City"
                      required
                      value={school.city}
                      onChange={(e) =>
                        setSchool({ ...school, city: e.target.value })
                      }
                    />
                    <Select
                      label="State"
                      required
                      value={school.state}
                      onChange={handleStateChange}
                    >
                      <option value="" disabled>
                        Select State
                      </option>
                      {MALAYSIA_STATES.map((s) => (
                        <option key={s.state} value={s.state}>
                          {s.state}
                        </option>
                      ))}
                    </Select>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Input
                      label="Contact Number"
                      value={school.contact_no}
                      onChange={(e) =>
                        setSchool({ ...school, contact_no: e.target.value })
                      }
                    />
                    <Input
                      label="Latitude"
                      type="number"
                      step="any"
                      value={school.latitude}
                      onChange={(e) =>
                        setSchool({ ...school, latitude: e.target.value })
                      }
                    />
                    <Input
                      label="Longitude"
                      type="number"
                      step="any"
                      value={school.longitude}
                      onChange={(e) =>
                        setSchool({ ...school, longitude: e.target.value })
                      }
                    />
                  </div>

                  <div className="flex gap-3 pt-4 border-t border-slate-100">
                    <Button type="submit" variant="primary" className="flex-1">
                      
                      Save Changes
                    </Button>
                    <Button
                      variant="cancel"
                      onClick={handleCancelEdit}
                      className="flex-1"
                      type="button"
                    >
                      
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>
          </Card>
        </div>
      </div>

      {/* 4-Card Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          {
            label: "Total Assets",
            value: overview.totalAssets,
            helper: "Registered school inventory",
            icon: ArchiveBoxIcon,
            iconBg: "bg-teal-50 text-teal-700 border-teal-100",
            topAccent: "border-t-teal-500",
            tab: "asset-master-list",
          },
          {
            label: "Locations",
            value: overview.totalLocations,
            helper: `${overview.roomCount} ${overview.roomCount === 1 ? "room" : "rooms"} mapped`,
            icon: MapPinIcon,
            iconBg: "bg-sky-50 text-sky-700 border-sky-100",
            topAccent: "border-t-sky-500",
            tab: "locations",
          },
          {
            label: "Pending Audit Requests",
            value: overview.pendingAuditCount,
            helper: "Marked Audit Requested",
            icon: QrCodeIcon,
            iconBg: "bg-amber-50 text-amber-700 border-amber-100",
            topAccent: "border-t-amber-500",
            tab: "web-audit",
          },
          {
            label: "Linked Telemetry Stations",
            value: overview.linkedStationsCount,
            helper: "iHYDRO river-level feeds",
            icon: SignalIcon,
            iconBg: "bg-emerald-50 text-emerald-700 border-emerald-100",
            topAccent: "border-t-emerald-500",
            tab: "telemetry-stations",
          },
        ].map((item) => {
          const Icon = item.icon;
          const clickable = typeof navigate === "function";
          return (
            <button
              key={item.label}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && navigate(item.tab)}
              className={`text-left w-full bg-white rounded-lg border border-slate-200 border-t-4 ${item.topAccent} shadow-xs overflow-hidden p-5 flex items-start justify-between gap-3 transition-colors ${
                clickable
                  ? "hover:border-x-slate-300 hover:border-b-slate-300 hover:bg-slate-50/80 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                  : "cursor-default"
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {item.label}
                </p>
                <p className="text-2xl font-bold text-slate-900 tabular-nums-ops mt-1">
                  {item.value}
                </p>
                <p className="text-xs text-slate-500 mt-1">{item.helper}</p>
              </div>
              <div
                className={`p-2.5 rounded-lg border shrink-0 ${item.iconBg}`}
              >
                <Icon className="w-5 h-5" />
              </div>
            </button>
          );
        })}
      </div>

      {/* 2-Column Operational Reference Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        {/* Left: Key Contacts & Roles */}
        <Card className="h-full flex flex-col overflow-hidden border-slate-200 border-t-4 border-t-teal-600">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <UsersIcon className="w-5 h-5 text-teal-700 shrink-0" />
              <h2 className="text-base font-bold text-slate-800">
                Key Contacts &amp; Roles
              </h2>
            </div>
            {school.ptj_code && (
              <Badge variant="neutral">PTJ: {school.ptj_code}</Badge>
            )}
          </div>

          <div className="p-6 space-y-5 flex-1">
            {/* Headmaster */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Headmaster
              </p>
              {overview.headmasters.length > 0 ? (
                <div className="space-y-2">
                  {overview.headmasters.map((person) => (
                    <div
                      key={person.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <p className="text-sm font-bold text-slate-900">
                        {person.full_name || "Unnamed Staff"}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 mt-0.5">
                        {person.email && <span>{person.email}</span>}
                        {person.phone_no && (
                          <span className="tabular-nums-ops">
                            {person.phone_no}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 italic">Not assigned</p>
              )}
            </div>

            {/* Asset Teacher */}
            <div className="space-y-1.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Asset Teacher
              </p>
              {overview.assetTeachers.length > 0 ? (
                <div className="space-y-2">
                  {overview.assetTeachers.map((person) => (
                    <div
                      key={person.id}
                      className="p-3 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <p className="text-sm font-bold text-slate-900">
                        {person.full_name || "Unnamed Staff"}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-slate-600 mt-0.5">
                        {person.email && <span>{person.email}</span>}
                        {person.phone_no && (
                          <span className="tabular-nums-ops">
                            {person.phone_no}
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500 italic">Not assigned</p>
              )}
            </div>

            {/* PPD / PTJ & Emergency Contact */}
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <div className="flex items-center gap-2">
                <ShieldExclamationIcon className="w-4 h-4 text-slate-500 shrink-0" />
                <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  PPD / JPN &amp; Emergency Reference
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                    PTJ / State Office
                  </p>
                  <p className="text-sm font-bold text-slate-900 mt-1">
                    {school.ptj_code || "—"}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    {school.state || "State not specified"}
                  </p>
                </div>
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="font-semibold text-slate-500 uppercase tracking-wider text-[11px]">
                    School Office &amp; Emergency
                  </p>
                  <p className="text-sm font-bold text-slate-900 tabular-nums-ops mt-1">
                    {school.contact_no || "Not specified"}
                  </p>
                  <p className="text-slate-600 mt-0.5">
                    National Emergency:{" "}
                    <span className="font-bold text-slate-800 tabular-nums-ops">
                      999
                    </span>
                  </p>
                </div>
              </div>
            </div>
          </div>
        </Card>

        {/* Right: Rooms & Quick Navigation */}
        <Card className="h-full flex flex-col overflow-hidden border-slate-200 border-t-4 border-t-sky-600">
          <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
            <BuildingOffice2Icon className="w-5 h-5 text-teal-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-800">
              Rooms &amp; Quick Navigation
            </h2>
          </div>

          <div className="p-6 space-y-6 flex-1 flex flex-col">
            {/* Compact Location Breakdown */}
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Location Hierarchy Summary
              </p>
              <div className="grid grid-cols-3 gap-3">
                {[
                  { label: "Blocks", count: overview.blockCount },
                  { label: "Floors", count: overview.floorCount },
                  { label: "Rooms", count: overview.roomCount },
                ].map((tier) => (
                  <div
                    key={tier.label}
                    className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-center"
                  >
                    <p className="text-2xl font-bold text-slate-900 tabular-nums-ops">
                      {tier.count}
                    </p>
                    <p className="text-xs font-semibold text-slate-500 mt-0.5">
                      {tier.label}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Quick Navigation Links */}
            <div className="space-y-2 mt-auto">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Quick Navigation
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    label: "Master Asset List",
                    subtitle: "Browse & filter assets",
                    tab: "asset-master-list",
                    icon: ArchiveBoxIcon,
                  },
                  canViewAssetsByLocation
                    ? {
                        label: "Assets by Location",
                        subtitle: "Room-by-room inventory",
                        tab: "assets-by-location",
                        icon: BuildingOffice2Icon,
                      }
                    : {
                        label: "Location Manager",
                        subtitle: "View blocks & rooms",
                        tab: "locations",
                        icon: MapPinIcon,
                      },
                  {
                    label: "Asset Audit",
                    subtitle: "Scan QR or request audit",
                    tab: "web-audit",
                    icon: QrCodeIcon,
                  },
                  {
                    label: "Telemetry Stations",
                    subtitle: "Live water-level feeds",
                    tab: "telemetry-stations",
                    icon: SignalIcon,
                  },
                ].map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.tab}
                      type="button"
                      disabled={typeof navigate !== "function"}
                      onClick={() => navigate?.(link.tab)}
                      className="group p-3.5 rounded-lg border border-slate-200 bg-white hover:border-teal-300 hover:bg-teal-50/40 text-left flex items-center justify-between gap-2.5 transition-colors cursor-pointer disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="p-2 rounded-md bg-slate-100 group-hover:bg-teal-100 text-slate-600 group-hover:text-teal-700 transition-colors shrink-0">
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-800 group-hover:text-teal-900 truncate">
                            {link.label}
                          </p>
                          <p className="text-xs text-slate-500 truncate">
                            {link.subtitle}
                          </p>
                        </div>
                      </div>
                      <ArrowRightIcon className="w-4 h-4 text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};

export default SchoolProfile;
