// Room QR format shared with the web dashboard (arus-sams src/utils/roomQr.js):
// {school code}-LOC-{5-digit location_id}, e.g. YBA1346-LOC-00012. Change both together.
const ROOM_QR = /^(.+)-LOC-(\d{1,10})$/;

/** The location_id inside a room QR, or null when the code is not a room QR. */
export function parseRoomQr(value: string): number | null {
  const m = ROOM_QR.exec(value.trim().toUpperCase());
  return m ? Number(m[2]) : null;
}

export const isRoomQr = (value: string) => parseRoomQr(value) !== null;
