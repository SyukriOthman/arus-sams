import { supabase } from '@/lib/supabase';
import { buildLocationPaths } from '@/lib/format';
import type { EvacuationStatus, LocationRow, MoveRequest, Role } from '@/types/database';
import { confirmFloodMove, type FloodMovable } from '@/features/evacuation/protectInPlace';
import { readRoomSpace, spaceNote, type RoomSpace } from './capacity';
import { isRoomQr, parseRoomQr } from './roomQr';

// Data access for "Move Assets": scan the destination room, then the assets placed in it.
// Flood move:   the asset gets a temporary location; its home room is kept. The database trigger
//               sync_asset_location_on_evacuation does this when an order becomes "evacuated".
// Routine move: needs the Headmaster's approval (asset_move_requests, reviewed on the web) and
//               changes the asset's real location through the RPC execute_approved_asset_move.

export type MoveMode = 'flood' | 'routine';

export type MoveRoom = { locationId: number; name: string; path: string; isSafeZone: boolean; maxCapacity?: number | null };

export type ScannedRoom = { room: MoveRoom; locationPaths: Record<number, string> };

/** `space` is null when there is no Safe Zone limit to show. */
export type MoveSession = ScannedRoom & { mode: MoveMode; space: RoomSpace | null };

export type MoveActor = { id: string; name: string; role: Role; schoolId: string };

export type MoveResult = { assetName: string; qrId: string; note: string; space: RoomSpace | null };

type MoveAsset = FloodMovable & {
  asset_id: string;
  status: string | null;
  location_id: number | null;
};

/** Like fetchActiveEmergency, but throws: a failed check must never look like "no flood". */
export async function isEvacuationActive(schoolId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('evacuation_orders')
    .select('order_id', { count: 'exact', head: true })
    .eq('school_id', schoolId)
    .in('status', ['pending', 'in_progress']);
  if (error) throw error;
  return (count ?? 0) > 0;
}

/** The school room behind a room QR. Also used by Return Assets. */
export async function findScannedRoom(roomQr: string, schoolId: string): Promise<ScannedRoom> {
  const locationId = parseRoomQr(roomQr);
  if (locationId === null) {
    throw new Error('This is not a room QR code. Scan the label on the room first, then the assets.');
  }
  const { data, error } = await supabase
    .from('locations')
    .select('location_id, school_id, parent_location_id, location_name, location_type, elevation_offset, is_safe_zone, max_capacity')
    .eq('school_id', schoolId);
  if (error) throw error;

  const locations = (data ?? []) as LocationRow[];
  const room = locations.find((l) => l.location_id === locationId);
  if (!room || room.location_type !== 'room') {
    throw new Error(`Room "${roomQr}" was not found in your school. Print a new label from the web dashboard.`);
  }
  const locationPaths = buildLocationPaths(locations);
  return {
    locationPaths,
    room: {
      locationId,
      name: room.location_name,
      path: locationPaths[locationId] ?? room.location_name,
      isSafeZone: Boolean(room.is_safe_zone),
      maxCapacity: room.max_capacity,
    },
  };
}

/** Free space in a Safe Zone during a Flood Move (rule F21). A failed count never stops a move. */
function checkSpace(room: MoveRoom, mode: MoveMode, schoolId: string): Promise<RoomSpace | null> {
  if (mode !== 'flood') return Promise.resolve(null);
  return readRoomSpace(room, async () => {
    const { count, error } = await supabase
      .from('assets')
      .select('asset_id', { count: 'exact', head: true })
      .eq('school_id', schoolId)
      .eq('location_id', room.locationId);
    if (error || count == null) throw error ?? new Error('No count returned.');
    return count;
  });
}

/**
 * Checks the scanned room and decides the move type. The type stays the same until another room is
 * scanned, so the last asset on the evacuation list does not switch the session to a routine move.
 */
export async function startMoveSession(roomQr: string, actor: MoveActor): Promise<MoveSession> {
  const [scanned, flood] = await Promise.all([findScannedRoom(roomQr, actor.schoolId), isEvacuationActive(actor.schoolId)]);
  if (!flood && actor.role === 'standard_teacher') {
    throw new Error('No flood evacuation is active. Ask an Asset Teacher to move this asset.');
  }
  const mode: MoveMode = flood ? 'flood' : 'routine';
  return { ...scanned, mode, space: await checkSpace(scanned.room, mode, actor.schoolId) };
}

/** `askProtectInPlace` shows the Protect-in-Place warning (rule F24, Flood Moves only). */
export async function moveScannedAsset(
  assetQr: string,
  session: MoveSession,
  actor: MoveActor,
  askProtectInPlace: (message: string) => Promise<boolean>,
): Promise<MoveResult> {
  if (isRoomQr(assetQr)) {
    throw new Error('That is a room QR code. Tap "Change Room" to move assets into another room.');
  }
  const { data, error } = await supabase
    .from('assets')
    .select('asset_id, asset_name, status, location_id, home_location_id, is_movable, immovable_reason')
    .eq('qr_code_id', assetQr)
    .eq('school_id', actor.schoolId)
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`No asset with QR ID "${assetQr}" in your school.`);

  const asset = data as MoveAsset;
  if (asset.status === 'Disposed') throw new Error(`${asset.asset_name} is already disposed.`);

  if (session.mode === 'flood') {
    assertNotAlreadyThere(asset, session.room);
    if (!(await confirmFloodMove(asset, askProtectInPlace))) {
      throw new Error(`Cancelled. ${asset.asset_name} stays in its room (Protect in Place).`);
    }
  }
  const note = session.mode === 'flood' ? await moveForFlood(asset, session, actor) : await moveRoutine(asset, session, actor);
  // Counted again after every asset, so scans from other phones are included.
  const space = await checkSpace(session.room, session.mode, actor.schoolId);
  return { assetName: asset.asset_name, qrId: assetQr, note: note + spaceNote(space), space };
}

// ── Flood move ──────────────────────────────────────────────────────────────

async function updateOrder(orderId: string, from: EvacuationStatus[], fields: Record<string, unknown>) {
  const { data, error } = await supabase
    .from('evacuation_orders')
    .update({ ...fields, updated_at: new Date().toISOString() })
    .eq('order_id', orderId)
    .in('status', from)
    .select('order_id');
  if (error) throw error;
  if (!data?.length) throw new Error('This task was changed by someone else. Scan the asset again.');
}

function assertNotAlreadyThere(asset: MoveAsset, room: MoveRoom) {
  if (asset.location_id !== room.locationId) return;
  throw new Error(
    asset.home_location_id != null
      ? `${asset.asset_name} is already recorded in ${room.name}.`
      : `${room.name} is the original room of ${asset.asset_name}. Scan the room you moved it to.`,
  );
}

async function moveForFlood(asset: MoveAsset, { room }: MoveSession, actor: MoveActor): Promise<string> {
  const { data, error } = await supabase
    .from('evacuation_orders')
    .select('order_id, status')
    .eq('asset_id', asset.asset_id)
    .in('status', ['pending', 'in_progress', 'evacuated'])
    .order('created_at', { ascending: false })
    .limit(1);
  if (error) throw error;
  const order = data?.[0] as { order_id: string; status: EvacuationStatus } | undefined;

  const placed = { status: 'evacuated', target_location_id: room.locationId, handled_by_name: actor.name };

  if (order?.status === 'evacuated') {
    // Moved again, e.g. to a higher floor. The trigger only runs when the status changes to
    // "evacuated", so the order is reopened first. The home room is kept by the trigger.
    await updateOrder(order.order_id, ['evacuated'], { status: 'in_progress', handled_by_name: actor.name });
    await updateOrder(order.order_id, ['in_progress'], placed);
    return `Moved again to ${room.name}`;
  }
  if (order) {
    await updateOrder(order.order_id, ['pending', 'in_progress'], placed);
    return `Evacuated to ${room.name}`;
  }

  // Not on the generated list: the teacher's own judgement counts as a flood move too.
  const { data: last, error: rankError } = await supabase
    .from('evacuation_orders')
    .select('priority_rank')
    .eq('school_id', actor.schoolId)
    .in('status', ['pending', 'in_progress', 'evacuated'])
    .order('priority_rank', { ascending: false })
    .limit(1);
  if (rankError) throw rankError;
  const { error: insertError } = await supabase.from('evacuation_orders').insert([
    {
      school_id: actor.schoolId,
      asset_id: asset.asset_id,
      from_location_id: asset.location_id,
      priority_rank: ((last?.[0]?.priority_rank as number | undefined) ?? 0) + 1,
      ...placed,
    },
  ]);
  if (insertError) {
    // 42501 = blocked by Row-Level Security: only Headmasters and Asset Teachers may add orders.
    if (insertError.code === '42501') {
      throw new Error(`${asset.asset_name} is not on the evacuation list. Ask an Asset Teacher or the Headmaster to scan it.`);
    }
    throw insertError;
  }
  return `Evacuated to ${room.name} (was not on the list)`;
}

// ── Routine move ────────────────────────────────────────────────────────────

async function approveRequest(requestId: string, actor: MoveActor) {
  const { data, error } = await supabase
    .from('asset_move_requests')
    .update({ status: 'approved', approved_by: actor.id, approved_at: new Date().toISOString() })
    .eq('request_id', requestId)
    .eq('status', 'pending')
    .select('request_id');
  if (error) throw error;
  if (!data?.length) throw new Error('This move request was changed by someone else. Scan the asset again.');
}

async function executeRequest(requestId: string) {
  const { error } = await supabase.rpc('execute_approved_asset_move', { p_request_id: requestId });
  if (error) throw error;
}

async function moveRoutine(asset: MoveAsset, { room, locationPaths }: MoveSession, actor: MoveActor): Promise<string> {
  if (asset.home_location_id != null) {
    throw new Error(`${asset.asset_name} is still in a temporary flood location. Return it to its home room first.`);
  }
  if (asset.location_id === room.locationId) throw new Error(`${asset.asset_name} is already in ${room.name}.`);

  const { data, error } = await supabase
    .from('asset_move_requests')
    .select('request_id, status, to_location_id')
    .eq('asset_id', asset.asset_id)
    .in('status', ['approved', 'pending'])
    .order('requested_at', { ascending: false });
  if (error) throw error;

  const requests = (data ?? []) as MoveRequest[];
  const here = requests.filter((r) => r.to_location_id === room.locationId);
  const approvedHere = here.find((r) => r.status === 'approved');
  const approvedElsewhere = requests.find((r) => r.status === 'approved' && r.to_location_id !== room.locationId);
  const isHeadmaster = actor.role === 'headmaster';

  if (approvedHere) {
    await executeRequest(approvedHere.request_id);
    return `Moved to ${room.name}`;
  }
  if (approvedElsewhere) {
    const approvedPath = locationPaths[approvedElsewhere.to_location_id] ?? 'another room';
    throw new Error(`${asset.asset_name} is approved for ${approvedPath}, not ${room.name}.`);
  }
  if (!isHeadmaster) {
    throw new Error(
      requests.length
        ? `${asset.asset_name} is still waiting for the Headmaster's approval.`
        : `${asset.asset_name} has no approved move. Request it on the web dashboard first.`,
    );
  }

  // The Headmaster may move an asset directly. It is still saved as a request, so there is a record.
  let requestId = here[0]?.request_id;
  if (!requestId) {
    const { data: created, error: createError } = await supabase
      .from('asset_move_requests')
      .insert([
        {
          school_id: actor.schoolId,
          asset_id: asset.asset_id,
          from_location_id: asset.location_id,
          to_location_id: room.locationId,
          reason: 'Direct move by Headmaster (mobile scan)',
          status: 'pending',
          requested_by: actor.id,
        },
      ])
      .select('request_id')
      .single();
    if (createError) throw createError;
    requestId = created.request_id as string;
  }
  await approveRequest(requestId, actor);
  await executeRequest(requestId);
  return `Moved to ${room.name}`;
}
