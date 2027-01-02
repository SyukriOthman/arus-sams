export const STATION_COLORS = [
  {
    key: "teal",
    hex: "#0d9488",
    topBorder: "border-t-teal-600",
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  {
    key: "blue",
    hex: "#2563eb",
    topBorder: "border-t-blue-600",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200",
  },
  {
    key: "violet",
    hex: "#7c3aed",
    topBorder: "border-t-violet-600",
    badgeClass: "bg-violet-50 text-violet-700 border-violet-200",
  },
];

export function getStationColor(priority) {
  const index = (Math.max(1, Number(priority) || 1) - 1) % STATION_COLORS.length;
  return STATION_COLORS[index];
}
