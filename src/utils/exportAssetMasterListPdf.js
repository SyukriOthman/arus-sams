import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export function sanitizeLocationText(text) {
  return String(text || "")
    .replace(/\s*\u203A\s*/g, " > ")
    .trim();
}

export function resolveAssetGroupLocation(
  asset,
  locationPaths = {},
  locationNames = {},
) {
  const currentId = asset?.location_id;
  const homeId = asset?.home_location_id;

  const currentLoc =
    (currentId && (locationPaths[currentId] || locationNames[currentId])) || "";
  if (currentLoc.trim()) {
    return sanitizeLocationText(currentLoc);
  }

  const homeLoc =
    (homeId && (locationPaths[homeId] || locationNames[homeId])) || "";
  if (homeLoc.trim()) {
    return sanitizeLocationText(homeLoc);
  }

  return "Unassigned";
}

export function getShortHomeLocation(
  asset,
  locationNames = {},
  locationPaths = {},
) {
  const homeId = asset?.home_location_id;
  if (!homeId) return "Unassigned";

  const directName = locationNames[homeId];
  if (typeof directName === "string" && directName.trim()) {
    return directName.trim();
  }

  const fullPath = locationPaths[homeId];
  if (typeof fullPath === "string" && fullPath.trim()) {
    const parts = fullPath
      .split(/\s*(?:\u203A|>)\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts[parts.length - 1];
  }

  return "Unassigned";
}

export function formatAssetStatusCell(
  asset,
  lastAudit,
  locationNames = {},
  locationPaths = {},
) {
  let label;
  if (asset?.status === "Disposal Approved") {
    label = "DISPOSAL APPROVED";
  } else if (
    asset?.status === "Disposal Rejected" ||
    asset?.status === "Rejected"
  ) {
    label = "DISPOSAL REJECTED";
  } else if (asset?.status === "Disposal Requested") {
    label = "DISPOSAL REQUESTED";
  } else if (asset?.status === "Disposed") {
    label = "DISPOSED";
  } else if (asset?.status === "Lost") {
    label = "LOST";
  } else if (asset?.status === "Under Maintenance") {
    label = "UNDER MAINTENANCE";
  } else if (asset?.status === "Broken") {
    label = "BROKEN";
  } else if (asset?.home_location_id) {
    label = "MOVED";
  } else if (lastAudit?.usage_status === "In Use") {
    label = "IN USE";
  } else {
    label = String(asset?.status || "Unknown").toUpperCase();
  }

  if (asset?.home_location_id) {
    const shortHome = getShortHomeLocation(asset, locationNames, locationPaths);
    return `${label}\nHome: ${shortHome}`;
  }

  return label;
}

export function formatLastAuditedCell(lastAudit) {
  if (!lastAudit?.verified_at) return "Never";
  const parsed = new Date(lastAudit.verified_at);
  if (Number.isNaN(parsed.getTime())) return "Never";
  return parsed.toLocaleDateString("en-MY", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function groupAssetsByLocation(
  assets = [],
  locationPaths = {},
  locationNames = {},
) {
  const buckets = new Map();

  assets.forEach((asset) => {
    const location = resolveAssetGroupLocation(
      asset,
      locationPaths,
      locationNames,
    );
    if (!buckets.has(location)) {
      buckets.set(location, { location, assets: [] });
    }
    buckets.get(location).assets.push(asset);
  });

  return Array.from(buckets.values()).sort((a, b) => {
    const aUnassigned = a.location === "Unassigned";
    const bUnassigned = b.location === "Unassigned";
    if (aUnassigned !== bUnassigned) return aUnassigned ? 1 : -1;
    return a.location.localeCompare(b.location);
  });
}

export function buildAssetMasterListRow(
  asset,
  lastAudit,
  locationNames = {},
  locationPaths = {},
) {
  return [
    asset?.qr_code_id || "No QR",
    asset?.asset_name || "Unnamed",
    asset?.category || "Uncategorized",
    formatAssetStatusCell(asset, lastAudit, locationNames, locationPaths),
    formatLastAuditedCell(lastAudit),
  ];
}

function getStatusStyle(statusText) {
  const firstLine = String(statusText || "")
    .split("\n")[0]
    .trim()
    .toUpperCase();

  if (
    firstLine === "IN USE" ||
    firstLine === "ACTIVE" ||
    firstLine === "DISPOSAL APPROVED"
  ) {
    return {
      fontStyle: "bold",
      textColor: [6, 95, 70],
      fillColor: [236, 253, 245],
    };
  }
  if (
    firstLine === "MOVED" ||
    firstLine === "DISPOSAL REQUESTED" ||
    firstLine === "UNDER MAINTENANCE" ||
    firstLine === "BROKEN"
  ) {
    return {
      fontStyle: "bold",
      textColor: [146, 64, 14],
      fillColor: [255, 251, 235],
    };
  }
  if (
    firstLine === "DISPOSED" ||
    firstLine === "LOST" ||
    firstLine === "DISPOSAL REJECTED"
  ) {
    return {
      fontStyle: "bold",
      textColor: [153, 27, 27],
      fillColor: [254, 242, 242],
    };
  }
  if (firstLine === "AUDIT REQUESTED") {
    return {
      fontStyle: "bold",
      textColor: [15, 118, 110],
      fillColor: [240, 253, 250],
    };
  }
  return null;
}

export function exportAssetMasterListPdf({
  schoolName = "SK Rantau Panjang",
  assets = [],
  activeTab = "All",
  searchTerm = "",
  locationPaths = {},
  locationNames = {},
  lastUsageMap = {},
}) {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "pt",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 28;
  const usableWidth = pageWidth - marginX * 2;
  const now = new Date();
  const stamp = now.toLocaleString("en-MY", {
    dateStyle: "medium",
    timeStyle: "short",
  });

  const displaySchoolName = (schoolName || "SK Rantau Panjang").trim();
  const trimmedSearch = String(searchTerm || "").trim();
  const locationGroups = groupAssetsByLocation(
    assets,
    locationPaths,
    locationNames,
  );

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text(`${displaySchoolName} - Asset Master List`, marginX, 32);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Generated: ${stamp}  |  Tab: ${activeTab}${trimmedSearch ? `  |  Search: "${trimmedSearch}"` : ""}  |  Total Assets: ${assets.length}  |  Locations: ${locationGroups.length}`,
    marginX,
    47,
  );

  let y = 62;

  locationGroups.forEach((group) => {
    if (y > pageHeight - 115) {
      doc.addPage();
      y = 32;
    }

    const assetLabel = group.assets.length === 1 ? "asset" : "assets";
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(0, 0, 0);
    doc.text(
      `${group.location}  (${group.assets.length} ${assetLabel})`,
      marginX,
      y + 10,
    );

    const body = group.assets.map((asset) =>
      buildAssetMasterListRow(
        asset,
        lastUsageMap[asset.asset_id],
        locationNames,
        locationPaths,
      ),
    );

    autoTable(doc, {
      startY: y + 16,
      margin: { left: marginX, right: marginX },
      tableWidth: usableWidth,
      theme: "grid",
      head: [["Tag ID (QR)", "Asset Name", "Category", "Status", "Last Audited"]],
      body,
      styles: {
        font: "helvetica",
        fontSize: 8.5,
        cellPadding: 3.5,
        overflow: "linebreak",
        textColor: [0, 0, 0],
        lineColor: [0, 0, 0],
        lineWidth: 0.6,
      },
      headStyles: {
        fillColor: [230, 230, 230],
        textColor: [0, 0, 0],
        fontStyle: "bold",
      },
      columnStyles: {
        0: { cellWidth: 92, fontStyle: "bold" },
        1: { cellWidth: "auto" },
        2: { cellWidth: 135 },
        3: { cellWidth: 155 },
        4: { cellWidth: 82, halign: "center" },
      },
      didParseCell(data) {
        if (data.section !== "body" || data.column.index !== 3) return;
        const style = getStatusStyle(data.cell.raw);
        if (!style) return;
        data.cell.styles.fontStyle = style.fontStyle;
        data.cell.styles.textColor = style.textColor;
        data.cell.styles.fillColor = style.fillColor;
      },
    });

    y = doc.lastAutoTable.finalY + 16;
  });

  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(0, 0, 0);
    doc.text(`Page ${i} / ${pages}`, pageWidth - marginX, pageHeight - 14, {
      align: "right",
    });
  }

  const safeSchoolName =
    displaySchoolName.replace(/[\\/:*?"<>|]/g, "").trim() || "SK Rantau Panjang";
  const safeTab =
    String(activeTab || "All")
      .replace(/[\\/:*?"<>|]/g, "")
      .trim() || "All";
  const dateStr = now.toISOString().slice(0, 10);

  doc.save(`${safeSchoolName} (Asset Master List - ${safeTab}) - ${dateStr}.pdf`);
}
