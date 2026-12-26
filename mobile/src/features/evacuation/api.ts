import { supabase } from '@/lib/supabase';
import { uniqueChannelName } from '@/lib/realtime';
import type { Asset, EvacuationLocation, EvacuationOrder, EvacuationStatus } from '@/types/database';

// Data access for the evacuation workflow added in the PWA Sarawak_Refactoring branch
// (features/telemetry/EvacuationTracker.jsx, useFloodDashboard.js and Sidebar.jsx).

// ── Same-app notification (replaces the PWA's window "evacuation_generated" event) ─────────
type Listener = () => void;
const listeners = new Set<Listener>();
export function onEvacuationGenerated(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export function emitEvacuationGenerated() {
  listeners.forEach((fn) => fn());
}

/** Port of fetchActiveEmergencyStatus in PWA Sidebar.jsx. */
export async function fetchActiveEmergency(schoolId: string): Promise<boolean> {
  const { count, error } = await supabase
    .from('evacuation_orders')
    .select('*', { count: 'exact', head: true })
    .eq('school_id', schoolId)
    .in('status', ['pending', 'in_progress']);
  if (error) return false;
  return (count ?? 0) > 0;
}

/** Realtime: calls `onChange` whenever this school's evacuation orders change. */
export function subscribeEvacuationOrders(schoolId: string, channelName: string, onChange: () => void) {
  const channel = supabase
    .channel(uniqueChannelName(`${channelName}-${schoolId}`))
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'evacuation_orders', filter: `school_id=eq.${schoolId}` },
      () => onChange(),
    )
    .subscribe();
  return () => {
    supabase.removeChannel(channel);
  };
}

export type ProtectInPlaceAsset = Pick<Asset, 'asset_id' | 'asset_name' | 'qr_code_id' | 'location_id' | 'immovable_reason'>;

export type EvacuationBoard = {
  orders: EvacuationOrder[];
  locationMap: Record<number, EvacuationLocation>;
  /** Null when only this list could not be loaded. */
  protectInPlace: ProtectInPlaceAsset[] | null;
};

/** Port of fetchOrders in PWA EvacuationTracker.jsx (current wave only). */
export async function fetchEvacuationBoard(schoolId: string): Promise<EvacuationBoard> {
  const [ordersRes, locationsRes, protectRes] = await Promise.all([
    supabase
      .from('evacuation_orders')
      .select(
        `order_id, asset_id, priority_rank, mcda_score, status, handled_by_name, created_at, updated_at,
         assets ( asset_name, criticality_level, acquisition_price, is_movable, immovable_reason ),
         from_location:locations!evacuation_orders_from_location_id_fkey ( location_id, location_name, parent_location_id ),
         target_location:locations!evacuation_orders_target_location_id_fkey ( location_id, location_name, parent_location_id )`,
      )
      .eq('school_id', schoolId)
      .neq('status', 'cancelled') // hide stood-down orders
      .neq('status', 'returned') // hide orders whose assets have been returned home
      .order('priority_rank', { ascending: true }),
    supabase.from('locations').select('location_id, location_name, parent_location_id').eq('school_id', schoolId),
    supabase
      .from('assets')
      .select('asset_id, asset_name, qr_code_id, location_id, immovable_reason')
      .eq('school_id', schoolId)
      .eq('is_movable', false)
      .in('status', ['Active', 'Safe'])
      .order('asset_name', { ascending: true }),
  ]);
  if (ordersRes.error) throw ordersRes.error;
  if (locationsRes.error) throw locationsRes.error;
  // FIX vs PWA: a failed Protect-in-Place read does not hide the task board.
  const protectInPlace = protectRes.error ? null : ((protectRes.data ?? []) as ProtectInPlaceAsset[]);

  const rawOrders = (ordersRes.data ?? []) as unknown as EvacuationOrder[];
  const ms = (o: EvacuationOrder) => (o.created_at ? new Date(o.created_at).getTime() : 0);

  // Keep only the current (or most recently completed) wave so earlier emergencies don't mix in.
  const activeWave = rawOrders.filter((o) => o.status === 'pending' || o.status === 'in_progress');
  let orders = rawOrders;
  if (activeWave.length > 0) {
    const earliestActive = Math.min(...activeWave.map(ms));
    orders = rawOrders.filter((o) => ms(o) >= earliestActive - 10000);
  } else if (rawOrders.length > 0) {
    const latestCompleted = Math.max(...rawOrders.map(ms));
    orders = rawOrders.filter((o) => ms(o) >= latestCompleted - 10000);
  }

  const locationMap: Record<number, EvacuationLocation> = {};
  ((locationsRes.data ?? []) as EvacuationLocation[]).forEach((loc) => {
    locationMap[loc.location_id] = loc;
  });
  return { orders, locationMap, protectInPlace };
}

/** Port of handleStatusChange in PWA EvacuationTracker.jsx. */
export async function setOrderStatus(orderId: string, nextStatus: EvacuationStatus, handlerName: string | null) {
  const { error } = await supabase
    .from('evacuation_orders')
    .update({ status: nextStatus, handled_by_name: handlerName, updated_at: new Date().toISOString() })
    .eq('order_id', orderId);
  if (error) throw error;
}

/** Port of handleEndEvacuation in PWA EvacuationTracker.jsx (stand-down). */
export async function endEvacuation(schoolId: string, staffName: string) {
  const { error } = await supabase
    .from('evacuation_orders')
    .update({ status: 'cancelled', handled_by_name: `Closed by ${staffName}`, updated_at: new Date().toISOString() })
    .eq('school_id', schoolId)
    .in('status', ['pending', 'in_progress']);
  if (error) throw error;
}

/** Port of handleGenerateEvacuationPlan in PWA useFloodDashboard.js. */
export async function generateEvacuationPlan(schoolId: string) {
  const { data, error } = await supabase.rpc('generate_evacuation_plan', { p_school_id: schoolId });
  if (error) throw error;
  emitEvacuationGenerated();
  return data;
}

/** Port of getLocationHierarchy in PWA EvacuationTracker.jsx: room name + "Block A › Ground Floor". */
export function getLocationHierarchy(
  loc: EvacuationLocation | null,
  locationMap: Record<number, EvacuationLocation>,
): { roomName: string; parentPath: string | null } {
  if (!loc) return { roomName: 'Unassigned Location', parentPath: null };
  const parents: string[] = [];
  const visited = new Set([loc.location_id]);
  let parentId = loc.parent_location_id;
  while (parentId && locationMap[parentId] && !visited.has(parentId)) {
    visited.add(parentId);
    const node = locationMap[parentId];
    parents.unshift(node.location_name);
    parentId = node.parent_location_id;
  }
  return { roomName: loc.location_name, parentPath: parents.length ? parents.join(' › ') : null };
}
