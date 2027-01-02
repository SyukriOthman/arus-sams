import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";

export function isEvacuationTaskDone(task) {
  const status = String(task?.status || "").trim().toLowerCase();
  return status === "evacuated" || status === "completed";
}

export function formatEvacuationDoneCell(task) {
  const status = String(task?.status || "").trim().toLowerCase();

  if (status === "evacuated" || status === "completed") {
    return "[/]";
  }
  if (status === "cancelled") {
    return "-";
  }
  return "[   ]";
}

export function buildEvacuationTableRow(task, idx) {
  return [
    task.rank != null ? `#${task.rank}` : `#${idx + 1}`,
    `${task.asset_name || "Unnamed"} (${task.asset_id || task.tag_id || "-"})`,
    task.from_location || "Unassigned",
    task.to_location || "Safe Zone",
    formatEvacuationDoneCell(task),
  ];
}

function extractBlockName(fromLocation) {
  const raw = (fromLocation || "Unassigned").trim();
  const [first] = raw.split("›");
  return (first || "Unassigned").trim();
}

export function exportEvacuationPdf({
  schoolName = "SK Rantau Panjang",
  allTasks = [],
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

  const blockBuckets = new Map();
  allTasks.forEach((task) => {
    const block = extractBlockName(task.from_location);
    if (!blockBuckets.has(block)) {
      blockBuckets.set(block, {
        block,
        tasks: [],
        totalScore: 0,
        hasScore: false,
        bestRank: Infinity,
      });
    }
    const bucket = blockBuckets.get(block);
    bucket.tasks.push(task);

    const numericScore = Number(task.mcda_score);
    if (task.mcda_score != null && Number.isFinite(numericScore)) {
      bucket.totalScore += numericScore;
      bucket.hasScore = true;
    }

    const rank = Number(task.rank);
    if (Number.isFinite(rank) && rank < bucket.bestRank) {
      bucket.bestRank = rank;
    }
  });

  const anyScoresPresent = Array.from(blockBuckets.values()).some(
    (b) => b.hasScore,
  );

  const rankedBlocks = Array.from(blockBuckets.values()).sort((a, b) => {
    if (anyScoresPresent) {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.tasks.length !== a.tasks.length)
        return b.tasks.length - a.tasks.length;
    } else {
      if (a.bestRank !== b.bestRank) return a.bestRank - b.bestRank;
      if (b.tasks.length !== a.tasks.length)
        return b.tasks.length - a.tasks.length;
    }
    return a.block.localeCompare(b.block);
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.setTextColor(0, 0, 0);
  doc.text(
    `${schoolName} - Evacuation List (Prioritized by Block MCDA)`,
    marginX,
    32,
  );

  const evacuatedTotal = allTasks.filter(isEvacuationTaskDone).length;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Generated: ${stamp}  |  Total Assets: ${allTasks.length}  |  Evacuated: ${evacuatedTotal}/${allTasks.length}  |  Blocks: ${rankedBlocks.length}${anyScoresPresent ? "" : "  |  MCDA Scores: N/A (ordered by rank)"}`,
    marginX,
    47,
  );

  let y = 62;

  rankedBlocks.forEach((bucket, blockIdx) => {
    const ordered = bucket.tasks
      .slice()
      .sort((a, b) => (a.rank ?? 999999) - (b.rank ?? 999999));

    if (y > pageHeight - 125) {
      doc.addPage();
      y = 32;
    }

    const scoreLabel = bucket.hasScore
      ? `Total MCDA: ${bucket.totalScore.toFixed(2)}`
      : "MCDA: N/A";

    const blockEvacuated = ordered.filter(isEvacuationTaskDone).length;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text(
      `Block Priority #${blockIdx + 1}: ${bucket.block}  (${ordered.length} assets, ${blockEvacuated} evacuated, ${scoreLabel})`,
      marginX,
      y + 10,
    );

    const body = ordered.map((t, idx) => buildEvacuationTableRow(t, idx));

    autoTable(doc, {
      startY: y + 16,
      margin: { left: marginX, right: marginX },
      tableWidth: usableWidth,
      theme: "grid",
      head: [
        ["Rank", "Asset & Tag", "From (Origin)", "To (Safe Zone)", "Done"],
      ],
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
        0: { cellWidth: 46, halign: "center", fontStyle: "bold" },
        1: { cellWidth: "auto" },
        2: { cellWidth: "auto" },
        3: { cellWidth: "auto" },
        4: { cellWidth: 46, halign: "center" },
      },
      didParseCell(data) {
        if (data.section !== "body") return;
        const task = ordered[data.row.index];
        if (isEvacuationTaskDone(task)) {
          if (data.column.index === 4) {
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.textColor = [6, 95, 70];
            data.cell.styles.fillColor = [236, 253, 245];
          } else {
            data.cell.styles.fillColor = [248, 250, 252];
          }
        } else if (
          String(task?.status || "").trim().toLowerCase() === "in_progress" &&
          data.column.index === 4
        ) {
          data.cell.styles.textColor = [146, 64, 14];
          data.cell.styles.fillColor = [255, 251, 235];
        }
      },
    });

    y = doc.lastAutoTable.finalY + 16;
  });

  const pages = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.text(`Page ${i} / ${pages}`, pageWidth - marginX, pageHeight - 14, {
      align: "right",
    });
  }

  const safeSchoolName =
    (schoolName || "SK Rantau Panjang")
      .replace(/[\\/:*?"<>|]/g, "")
      .trim() || "SK Rantau Panjang";
  const dateStr = now.toISOString().slice(0, 10);

  doc.save(`${safeSchoolName} (Evacuation Asset List) - ${dateStr}.pdf`);
}
