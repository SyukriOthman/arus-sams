// Hand-written row types for the tables the mobile app uses.
// TODO (report MNFR20): replace with generated types so web and mobile share one source:
//   npx supabase gen types typescript --project-id bjstxamhuhepjtxywkmc > src/types/supabase.ts

export type Role = 'superadmin' | 'headmaster' | 'asset_teacher' | 'standard_teacher';

export type Staff = {
  id: string;
  full_name: string;
  role: Role;
  email: string;
  school_id: string | null;
  phone_no?: string | null;
  ic_number?: string | null;
  profile_pic?: string | null;
};

export type School = {
  school_id: string;
  school_code: string | null;
  school_name: string | null;
  address_line: string | null;
  postcode: string | null;
  city: string | null;
  state: string | null;
  ptj_code: string | null;
  latitude: number | null;
  longitude: number | null;
  contact_no: string | null;
  logo_url?: string | null;
  branch_code?: string | null;
  last_qr_number?: number | null;
  sync_requested?: boolean | null;
};

export type AssetStatus =
  | 'Active'
  | 'Audit Requested'
  | 'Disposal Requested'
  | 'Disposal Approved'
  | 'Disposal Rejected'
  | 'Under Maintenance'
  | 'Broken'
  | 'Lost'
  | 'Disposed';

export type Asset = {
  asset_id: string;
  asset_name: string;
  registration_no: string | null;
  qr_code_id: string | null;
  qr_code_url?: string | null;
  category: string | null;
  status: AssetStatus | string | null;
  csp_height: number | null;
  location_id: number | null;
  /** Set while the asset sits in a safe zone after an evacuation; the room it came from. */
  home_location_id?: number | null;
  criticality_level?: number | null;
  /** False = Protect in Place: not on the Evacuation List. Set on the web. */
  is_movable?: boolean | null;
  immovable_reason?: string | null;
  /** Headmaster's justification, then the Ministry's remarks or rejection reason. */
  disposal_remarks?: string | null;
  school_id: string;
  created_at?: string;
};

export type LocationRow = {
  location_id: number;
  school_id: string;
  parent_location_id: number | null;
  location_name: string;
  location_type: 'block' | 'floor' | 'room';
  elevation_offset: number | null;
  is_safe_zone: boolean | null;
  /** How many assets the room can hold. */
  max_capacity: number | null;
};

export type MoveRequest = {
  request_id: string;
  status: 'pending' | 'approved' | 'rejected' | 'completed';
  to_location_id: number;
};

export type AssetCondition =
  | 'Good'
  | 'Needs Maintenance'
  | 'Damaged'
  | 'Missing'
  | 'Recommended for Disposal';

export type UsageStatus = 'In Use' | 'Not In Use';

export type AssetInspectionInsert = {
  asset_id: string;
  staff_id: string | null;
  session_id: string | null;
  asset_condition: AssetCondition;
  usage_status: UsageStatus;
  is_submerged: boolean;
  inspection_date: string;
  inspection_time: string;
  inspector_name: string;
  remarks: string | null;
  follow_up_action: string | null;
  image_url: string | null;
  verified_at: string;
};

export type WaterStatus = 'normal' | 'alert' | 'warning' | 'danger' | 'unknown';

// Evacuation workflow (PWA Sarawak_Refactoring: generate_evacuation_plan RPC + EvacuationTracker).
export type EvacuationStatus = 'pending' | 'in_progress' | 'evacuated' | 'cancelled' | 'returned';

export type EvacuationLocation = { location_id: number; location_name: string; parent_location_id: number | null };

export type EvacuationOrder = {
  order_id: string;
  asset_id: string;
  priority_rank: number;
  /** Priority Score from generate_evacuation_plan. Empty for assets added by a scan. */
  mcda_score: number | null;
  status: EvacuationStatus;
  handled_by_name: string | null;
  created_at: string | null;
  updated_at: string | null;
  assets: {
    asset_name: string | null;
    criticality_level: number | null;
    acquisition_price: number | null;
    is_movable: boolean | null;
    immovable_reason: string | null;
  } | null;
  from_location: EvacuationLocation | null;
  target_location: EvacuationLocation | null;
};
