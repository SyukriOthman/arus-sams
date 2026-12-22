import { useMemo } from "react";

function buildLocationPathsFromList(locations) {
  const byId = new Map();
  locations.forEach((loc) => byId.set(loc.location_id, loc));

  const paths = {};
  locations.forEach((loc) => {
    const parts = [];
    let current = loc;
    while (current) {
      parts.unshift(current.location_name);
      current = current.parent_location_id
        ? byId.get(current.parent_location_id)
        : null;
    }
    paths[loc.location_id] = parts.join(" › ");
  });

  return paths;
}

function buildLocationTreeMeta(locations, locationPaths) {
  const resolvedPaths = locationPaths || buildLocationPathsFromList(locations);

  const childCountByParent = new Map();
  locations.forEach((loc) => {
    if (loc.parent_location_id != null) {
      childCountByParent.set(
        loc.parent_location_id,
        (childCountByParent.get(loc.parent_location_id) || 0) + 1
      );
    }
  });

  const nodes = locations.map((loc) => {
    const fullPath = resolvedPaths[loc.location_id] || loc.location_name;
    const parts = fullPath.split(" › ");
    const hasChildren = (childCountByParent.get(loc.location_id) || 0) > 0;
    return {
      id: loc.location_id,
      fullPath,
      parts,
      hasChildren,
    };
  });

  const groups = new Map();
  nodes
    .slice()
    .sort((a, b) => a.fullPath.localeCompare(b.fullPath))
    .forEach((node) => {
      const groupKey = node.parts[0] || "OTHER";
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(node);
    });

  return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
}

export default function LocationSelect({
  value,
  onChange,
  locations = [],
  locationPaths = null,
  excludeLocationId = null,
  placeholder = "Select location...",
  disabled = false,
  required = false,
  disableContainers = true,
  className = "",
}) {
  const grouped = useMemo(
    () => buildLocationTreeMeta(locations, locationPaths),
    [locations, locationPaths]
  );

  const normalizedExclude =
    excludeLocationId != null && excludeLocationId !== ""
      ? Number(excludeLocationId)
      : null;

  return (
    <select
      value={value}
      onChange={onChange}
      disabled={disabled}
      required={required}
      className={`w-full px-3 py-2 border border-slate-300 rounded-xl text-xs text-slate-700 bg-white disabled:bg-slate-100 focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 outline-none ${className}`}
    >
      <option value="">{placeholder}</option>
      {grouped.map(([groupName, items]) => {
        const visibleItems = items.filter(
          (item) => Number(item.id) !== normalizedExclude
        );
        if (visibleItems.length === 0) return null;

        return (
          <optgroup key={groupName} label={groupName}>
            {visibleItems.map((item) => {
              const depth = Math.max(0, item.parts.length - 2);
              const label =
                item.parts.length > 1
                  ? item.parts.slice(1).join(" › ")
                  : item.fullPath;
              const isDisabled = disableContainers && item.hasChildren;

              return (
                <option key={item.id} value={item.id} disabled={isDisabled}>
                  {"\u00A0\u00A0".repeat(depth)}
                  {label}
                  {item.hasChildren ? " (Area)" : ""}
                </option>
              );
            })}
          </optgroup>
        );
      })}
    </select>
  );
}