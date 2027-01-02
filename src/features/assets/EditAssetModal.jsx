import { useState, useEffect } from "react";
import { supabase } from "../../supabaseClient";
import Card from "../../components/ui/Card";
import Button from "../../components/ui/Button";
import Input from "../../components/ui/Input";
import Select from "../../components/ui/Select";
import { XMarkIcon } from "@heroicons/react/24/outline";

const WORKFLOW_LOCKED_STATUSES = [
  "Disposal Requested",
  "Disposal Approved",
  "Disposed",
];

const ALLOWED_MANUAL_STATUSES = [
  "Active",
  "Under Maintenance",
  "Audit Requested",
  "Broken",
  "Lost",
];

export default function EditAssetModal({
  schoolId,
  asset,
  onClose,
  refreshData,
}) {
  const [locations, setLocations] = useState([]);
  const [assetName, setAssetName] = useState(asset.asset_name || "");
  const [category, setCategory] = useState(asset.category || "Electronics");
  const [locationId, setLocationId] = useState(
    asset.location_id !== null && asset.location_id !== undefined
      ? String(asset.location_id)
      : ""
  );
  const [moveReason, setMoveReason] = useState("");
  const [isMovable, setIsMovable] = useState(
    asset.is_movable !== undefined && asset.is_movable !== null
      ? Boolean(asset.is_movable)
      : true
  );
  const [immovableReason, setImmovableReason] = useState(
    asset.immovable_reason || ""
  );

  const isStatusLockedByWorkflow = WORKFLOW_LOCKED_STATUSES.includes(
    asset.status
  );
  const initialStatus = ALLOWED_MANUAL_STATUSES.includes(asset.status)
    ? asset.status
    : "Active";

  const [status, setStatus] = useState(initialStatus);
  const [loading, setLoading] = useState(false);

  const parsedSelectedLocationId = locationId ? parseInt(locationId, 10) : null;
  const isLocationChanging =
    parsedSelectedLocationId !== null &&
    parsedSelectedLocationId !== asset.location_id;

  useEffect(() => {
    const fetchLocations = async () => {
      const { data } = await supabase
        .from("locations")
        .select("location_id, location_name")
        .eq("school_id", schoolId)
        .eq("location_type", "room");
      if (data) setLocations(data);
    };
    fetchLocations();
  }, [schoolId]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    const trimmedImmovableReason = immovableReason.trim();
    if (!isMovable && !trimmedImmovableReason) {
      alert("Please provide a reason why this asset cannot be evacuated.");
      return;
    }

    setLoading(true);

    try {
      // 1. Update non-location metadata on assets (never location_id directly)
      const assetPayload = {
        asset_name: assetName,
        category,
        is_movable: isMovable,
        immovable_reason: isMovable ? null : trimmedImmovableReason,
      };

      if (
        !isStatusLockedByWorkflow &&
        ALLOWED_MANUAL_STATUSES.includes(status)
      ) {
        assetPayload.status = status;
      }

      const { error: assetError } = await supabase
        .from("assets")
        .update(assetPayload)
        .eq("asset_id", asset.asset_id);

      if (assetError) {
        throw new Error("Error updating asset: " + assetError.message);
      }

      // 2. If room changed, submit a pending move request for Headmaster approval
      if (isLocationChanging) {
        const {
          data: { user },
          error: authError,
        } = await supabase.auth.getUser();

        if (authError || !user) {
          throw new Error("You must be signed in to request a room move.");
        }

        const { error: reqError } = await supabase
          .from("asset_move_requests")
          .insert({
            school_id: schoolId,
            asset_id: asset.asset_id,
            from_location_id: asset.location_id ?? null,
            to_location_id: parsedSelectedLocationId,
            reason: moveReason.trim() || null,
            status: "pending",
            requested_by: user.id,
          });

        if (reqError) {
          throw new Error(
            "Details saved, but move request failed: " + reqError.message
          );
        }

        alert(
          "Asset details saved. Room relocation request submitted for Headmaster approval."
        );
      }

      refreshData();
      onClose();
    } catch (err) {
      alert(err.message);
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md">
        <Card className="w-full max-h-[90vh] overflow-y-auto shadow-2xl">
          <div className="p-6 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
            <h3 className="text-xl font-bold text-slate-800">
              Edit Asset Details
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              title="Close modal"
              className="p-1 hover:bg-slate-200 rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <XMarkIcon className="w-6 h-6 text-slate-500" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <Input
              label="Asset Tag ID"
              disabled
              value={asset.asset_id}
              className="font-mono bg-slate-100 cursor-not-allowed"
            />

            <Input
              label="Asset Name"
              required
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              placeholder="Enter asset name"
            />

            <Select
              label="Category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="Electronics">Electronics</option>
              <option value="Furniture">Furniture</option>
              <option value="Network Equipment">Network Equipment</option>
              <option value="Lab Equipment">Lab Equipment</option>
              <option value="Other">Other</option>
            </Select>

            <div>
              <Select
                label="Location / Room"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                required
              >
                <option value="" disabled>
                  Select a Location
                </option>
                {locations.map((loc) => (
                  <option key={loc.location_id} value={loc.location_id}>
                    {loc.location_name}
                  </option>
                ))}
              </Select>
              {isLocationChanging && (
                <p className="text-xs text-amber-700 mt-1.5">
                  Changing the room creates a{" "}
                  <span className="font-semibold">pending move request</span>.
                  The asset stays in its current room until Headmaster approval
                  and execution.
                </p>
              )}
            </div>

            {isLocationChanging && (
              <Input
                label="Reason for Room Move"
                required
                value={moveReason}
                onChange={(e) => setMoveReason(e.target.value)}
                placeholder="e.g., Classroom reallocation, lab setup"
              />
            )}

            <div>
              <Select
                label="Status"
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                disabled={isStatusLockedByWorkflow}
              >
                <option value="Active">Operational</option>
                <option value="Under Maintenance">Maintenance</option>
                <option value="Audit Requested">Request for Audit</option>
                <option value="Broken">Broken</option>
                <option value="Lost">Lost</option>
              </Select>
              {isStatusLockedByWorkflow && (
                <p className="text-xs text-amber-700 mt-1.5">
                  Current status is{" "}
                  <span className="font-bold">{asset.status}</span>. Changes to
                  disposal status must go through the Ministry approval and
                  disposal workflow.
                </p>
              )}
            </div>

            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/70 space-y-3">
              <label className="flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isMovable}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setIsMovable(checked);
                    if (checked) {
                      setImmovableReason("");
                    }
                  }}
                  className="mt-0.5 w-4 h-4 rounded border-slate-300 text-teal-600 focus:ring-teal-500 accent-teal-600"
                />
                <div className="text-sm">
                  <span className="font-semibold text-slate-800 block">
                    Movable during flood evacuation
                  </span>
                  <span className="text-xs text-slate-500">
                    Uncheck for heavy or fixed assets (e.g., built-in cabinets,
                    lab benches) to exclude them from evacuation orders and list
                    them under Protect-in-Place.
                  </span>
                </div>
              </label>

              {!isMovable && (
                <Input
                  label="Reason for Not Moving"
                  required
                  value={immovableReason}
                  onChange={(e) => setImmovableReason(e.target.value)}
                  placeholder="e.g., Built-in cabinet, too heavy to lift"
                />
              )}
            </div>

            <div className="flex gap-3 mt-8 pt-4 border-t border-slate-100">
              <Button
                type="button"
                onClick={onClose}
                variant="cancel"
                className="flex-1 py-2.5"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={loading}
                variant="primary"
                className="flex-1 py-2.5"
              >
                {loading
                  ? "Saving..."
                  : isLocationChanging
                  ? "Save & Request Move"
                  : "Save Changes"}
              </Button>
            </div>
          </form>
        </Card>
      </div>
    </div>
  );
}