import { supabase } from '@/lib/supabase';
import type { School } from '@/types/database';

// Read part of PWA components/SchoolProfile.jsx. Editing stays on the web dashboard.
export async function fetchSchool(schoolId: string): Promise<School | null> {
  const { data, error } = await supabase.from('schools').select('*').eq('school_id', schoolId).maybeSingle();
  if (error) throw error;
  return (data as School) ?? null;
}
