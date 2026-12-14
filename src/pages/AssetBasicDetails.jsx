import Card from "../components/ui/Card";
import Input from "../components/ui/Input";
import Select from "../components/ui/Select";

const WORKFLOW_LOCKED_STATUSES = [
  "Disposal Requested",
  "Disposal Approved",
  "Disposed",
];

export default function AssetBasicDetails({
  form,
  errors,
  handleInputChange,
  categories,
  subcategories,
  handleCategoryChange,
  handleSubCategoryChange,
  rooms,
  locationPaths,
  isReadOnly,
}) {
  const isDisposalLocked = WORKFLOW_LOCKED_STATUSES.includes(form.status);
  const isStatusDisabled = isReadOnly || isDisposalLocked;

  return (
    <Card className="p-6">
      <h3 className="text-sm font-bold text-slate-700 uppercase tracking-wider border-b pb-4 mb-6">
        Basic Identification
      </h3>

      <div className="space-y-6">
        <Input
          label="Asset Name / Description"
          value={form.assetDescription}
          onChange={handleInputChange("assetDescription")}
          disabled={isReadOnly}
          placeholder="e.g. Dell Latitude 3420 Laptop"
          error={errors.assetDescription}
        />
        {errors.assetDescription && (
          <p className="-mt-4 text-xs text-red-500 font-medium">
            {errors.assetDescription}
          </p>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Select
            label="Category"
            value={form.categoryCode}
            onChange={(e) => handleCategoryChange(e.target.value)}
            disabled={isReadOnly}
          >
            <option value="">Select Category</option>
            {categories.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>

          <Select
            label="Sub Category"
            value={form.subCategoryCode}
            onChange={(e) => handleSubCategoryChange(e.target.value)}
            disabled={isReadOnly || !form.categoryCode}
          >
            <option value="">Select Sub Category</option>
            {subcategories.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Select
            label="Location / Room"
            value={form.locationId}
            onChange={handleInputChange("locationId")}
            disabled={isReadOnly}
          >
            <option value="">Select Location</option>
            {rooms.map((r) => (
              <option key={r.location_id} value={r.location_id}>
                {locationPaths[r.location_id] || r.location_name}
              </option>
            ))}
          </Select>

          <div>
            <Select
              label="Current Condition"
              value={form.status}
              onChange={handleInputChange("status")}
              disabled={isStatusDisabled}
            >
              {isDisposalLocked && (
                <option value={form.status}>{form.status} (Workflow)</option>
              )}
              <option value="Active">Operational</option>
              <option value="Under Maintenance">Maintenance</option>
              <option value="Audit Requested">Request for Audit</option>
              <option value="Broken">Broken</option>
              <option value="Lost">Lost</option>
            </Select>
            {isDisposalLocked && (
              <p className="text-xs text-amber-700 mt-1.5">
                Status is managed by the disposal approval workflow and cannot be changed manually here.
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}