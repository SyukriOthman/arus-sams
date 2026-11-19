import { File } from 'expo-file-system';
import { supabase } from '@/lib/supabase';
import type { Staff } from '@/types/database';

export type ProfileData = { profile: Staff; schoolName: string; schoolCode: string };

// Port of fetchProfileData in PWA features/auth/UserProfile.jsx.
export async function fetchProfile(staffId: string): Promise<ProfileData> {
  const { data, error } = await supabase
    .from('staff')
    .select('id, full_name, role, email, phone_no, ic_number, school_id, profile_pic')
    .eq('id', staffId)
    .single();
  if (error || !data) throw new Error(error?.message ?? 'Profile not found.');
  let schoolName = '';
  let schoolCode = '';
  if (data.school_id) {
    const { data: school } = await supabase.from('schools').select('school_name, school_code').eq('school_id', data.school_id).maybeSingle();
    schoolName = school?.school_name ?? '';
    schoolCode = school?.school_code ?? '';
  }
  return { profile: data as Staff, schoolName, schoolCode };
}

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png'];

// Port of handleUpdateAvatar in PWA UserProfile.jsx (same bucket, naming and 2MB JPG/PNG rule).
export async function uploadAvatar(profile: Staff, image: { uri: string; mimeType?: string | null; fileSize?: number | null }) {
  const mime = (image.mimeType ?? 'image/jpeg').toLowerCase();
  const file = new File(image.uri);
  const size = image.fileSize ?? file.size ?? 0;
  if (!ALLOWED_TYPES.includes(mime) || size > MAX_FILE_SIZE) {
    throw new Error('Invalid format or size. Max 2MB JPG/PNG.');
  }
  const ext = mime.includes('png') ? 'png' : 'jpg';
  const fileName = `${profile.ic_number || profile.id}-update-${Date.now()}.${ext}`;
  const bytes = await file.arrayBuffer();

  const { error: uploadError } = await supabase.storage.from('avatar').upload(fileName, bytes, { contentType: mime });
  if (uploadError) throw new Error('Image upload failed: ' + uploadError.message);

  const url = supabase.storage.from('avatar').getPublicUrl(fileName).data.publicUrl;
  const { error: updateError } = await supabase.from('staff').update({ profile_pic: url }).eq('id', profile.id);
  if (updateError) throw new Error('Database update failed: ' + updateError.message);

  try {
    file.delete();
  } catch {
    // Cache file; the OS clears it anyway.
  }
  return url;
}

export async function changePassword(newPassword: string) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw new Error('Failed to update password: ' + error.message);
}

// Same strength rules as getPasswordStrength in the PWA.
export function getPasswordStrength(pwd: string): { label: string; color: string; width: `${number}%` } | null {
  if (!pwd) return null;
  if (pwd.length < 6) return { label: 'Too short', color: '#ef4444', width: '25%' };
  const score = [/[A-Z]/.test(pwd), /[0-9]/.test(pwd), /[^A-Za-z0-9]/.test(pwd)].filter(Boolean).length;
  if (score >= 2 && pwd.length >= 10) return { label: 'Strong', color: '#22c55e', width: '100%' };
  if (score >= 1 || pwd.length >= 8) return { label: 'Medium', color: '#facc15', width: '75%' };
  return { label: 'Weak', color: '#fb923c', width: '50%' };
}
