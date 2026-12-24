import QRCode from 'qrcode'

// ── ROOM QR SYSTEM ───────────────────────────────────────────────────────────
// A room QR encodes {school code}-LOC-{5-digit location_id}, e.g. YBA1346-LOC-00012.
// It is built from location_id, so it needs no extra database column and stays the
// same when a room is renamed. Asset QRs (YBA1346-00001) never contain "-LOC-".
// The mobile app reads this format in src/features/move/roomQr.ts: change both together.

export function buildRoomQrId(schoolCode, locationId) {
  if (!schoolCode) throw new Error('School code not set. Contact your administrator.')
  return `${schoolCode}-LOC-${String(locationId).padStart(5, '0')}`.toUpperCase()
}

export async function fetchSchoolLabelInfo(supabase, schoolId) {
  const { data, error } = await supabase
    .from('schools')
    .select('school_name, school_code, branch_code')
    .eq('school_id', schoolId)
    .single()
  if (error || !data) throw new Error('Could not fetch school data for room QR codes.')
  return { schoolName: data.school_name || '', code: data.branch_code || data.school_code }
}

// "Block A › Ground Floor" for a room (its parents only, not the room itself)
export function getParentPath(node, flatList) {
  const byId = new Map(flatList.map(l => [l.location_id, l]))
  const parts = []
  const visited = new Set([node.location_id])
  let cur = byId.get(node.parent_location_id)
  while (cur && !visited.has(cur.location_id)) {
    visited.add(cur.location_id)
    parts.unshift(cur.location_name)
    cur = byId.get(cur.parent_location_id)
  }
  return parts.join(' › ')
}

const escapeHtml = value =>
  String(value ?? '').replace(
    /[&<>"']/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]
  )

export function buildRoomLabelsHtml(labels, schoolName) {
  const cards = labels
    .map(
      l => `
      <div class="label${l.isSafeZone ? ' safe' : ''}">
        <div class="app-name">ARUS-SAMS · ROOM</div>
        <img class="qr-img" src="${l.dataUrl}" alt="Room QR code" />
        <div class="room-name">${escapeHtml(l.roomName)}</div>
        <div class="path">${escapeHtml(l.parentPath)}</div>
        ${l.isSafeZone ? '<div class="safe-tag">FLOOD SAFE ZONE</div>' : ''}
        <div class="qr-id">${escapeHtml(l.qrId)}</div>
        <div class="school">${escapeHtml(schoolName)}</div>
      </div>`
    )
    .join('')

  return `<!DOCTYPE html>
<html>
<head>
  <title>Room QR Labels — ${escapeHtml(schoolName)}</title>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    body { font-family: Arial, sans-serif; background: white; padding: 10mm; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; }
    .label { border: 1px dashed #999; border-radius: 6px; padding: 12px; text-align: center; page-break-inside: avoid; break-inside: avoid; }
    .label.safe { border: 2px solid #0d9488; }
    .app-name { font-size: 10px; color: #0d9488; font-weight: bold; margin-bottom: 6px; letter-spacing: 1px; }
    .qr-img { width: 200px; height: 200px; display: block; margin: 0 auto 6px; }
    .room-name { font-size: 18px; font-weight: bold; color: #111; }
    .path { font-size: 12px; color: #555; margin-top: 2px; }
    .safe-tag { display: inline-block; margin-top: 6px; padding: 2px 8px; border: 1px solid #0d9488; border-radius: 4px; font-size: 10px; font-weight: bold; color: #0f766e; }
    .qr-id { font-family: monospace; font-size: 12px; font-weight: bold; margin-top: 6px; }
    .school { font-size: 10px; color: #777; margin-top: 2px; }
    @media print { body { padding: 5mm; } }
  </style>
</head>
<body>
  <div class="grid">${cards}</div>
  <script>
    window.onload = function () {
      window.onafterprint = function () { window.close(); };
      window.print();
    };
  </script>
</body>
</html>`
}

// Opens the print window first (inside the click) so popup blockers allow it,
// then fills it once the QR images are ready.
export async function printRoomQrLabels(supabase, schoolId, rooms, flatList) {
  const printWindow = window.open('', '_blank')
  if (!printWindow) throw new Error('Allow pop-ups for this site to print room QR labels.')
  try {
    const { schoolName, code } = await fetchSchoolLabelInfo(supabase, schoolId)
    const labels = await Promise.all(
      rooms.map(async room => {
        const qrId = buildRoomQrId(code, room.location_id)
        return {
          qrId,
          roomName: room.location_name,
          parentPath: getParentPath(room, flatList),
          isSafeZone: Boolean(room.is_safe_zone),
          dataUrl: await QRCode.toDataURL(qrId, { width: 400, margin: 2 }),
        }
      })
    )
    printWindow.document.write(buildRoomLabelsHtml(labels, schoolName))
    printWindow.document.close()
  } catch (err) {
    printWindow.close()
    throw err
  }
}
