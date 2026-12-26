import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import type { Role, Staff } from '@/types/database';
import { MOBILE_ROLES, normalizeRole } from './roles';
import { signOutThisDevice } from './signOut';

// Replaces the PWA's useArusAuth hook.
// FIX vs PWA: the PWA kept a copy of the staff row in localStorage ("demo_session") and
// never restored the real Supabase session. Here the real Supabase session is persisted
// in SecureStore and the staff profile is re-read from the database on every app start.

type AuthState = {
  loading: boolean;
  session: Session | null;
  staff: Staff | null;
  role: Role | null;
  schoolId: string | null;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  updateStaff: (fields: Partial<Staff>) => void;
};

const AuthContext = createContext<AuthState | null>(null);

const STAFF_COLUMNS = 'id, role, full_name, school_id, email, profile_pic';

async function fetchStaff(userId: string): Promise<{ staff: Staff | null; error: string | null }> {
  const { data, error } = await supabase.from('staff').select(STAFF_COLUMNS).eq('id', userId).maybeSingle();
  if (error) return { staff: null, error: 'Signed in, but your staff profile could not be loaded: ' + error.message };
  if (!data) return { staff: null, error: 'Signed in, but no matching staff profile was found.' };
  const role = normalizeRole(data.role);
  if (!role) return { staff: null, error: 'Your account has an unknown role. Contact your administrator.' };
  if (!MOBILE_ROLES.includes(role)) {
    return { staff: null, error: 'Ministry accounts use the Arus-SAMS web dashboard. The mobile app is for school staff.' };
  }
  return { staff: { ...(data as Staff), role }, error: null };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [staff, setStaff] = useState<Staff | null>(null);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      const s = data.session;
      if (s) {
        const res = await fetchStaff(s.user.id);
        if (!mounted) return;
        if (res.staff) {
          setSession(s);
          setStaff(res.staff);
        } else {
          await signOutThisDevice(supabase.auth);
        }
      }
      setLoading(false);
    });

    // Keep only light work inside this callback (no awaited Supabase calls) to avoid auth deadlocks.
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'SIGNED_OUT') {
        setSession(null);
        setStaff(null);
      } else if (s) {
        setSession(s);
      }
    });

    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
    if (error) return error.message || 'Invalid credentials. Please try again.';
    if (!data.user) return 'Sign-in failed. Please try again.';
    const res = await fetchStaff(data.user.id);
    if (!res.staff) {
      await signOutThisDevice(supabase.auth);
      return res.error;
    }
    setSession(data.session);
    setStaff(res.staff);
    return null;
  }, []);

  const signOut = useCallback(async () => {
    await signOutThisDevice(supabase.auth);
    setSession(null);
    setStaff(null);
  }, []);

  const updateStaff = useCallback((fields: Partial<Staff>) => {
    setStaff((prev) => (prev ? { ...prev, ...fields } : prev));
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      session,
      staff,
      role: staff?.role ?? null,
      schoolId: staff?.school_id ?? null,
      signIn,
      signOut,
      updateStaff,
    }),
    [loading, session, staff, signIn, signOut, updateStaff],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>.');
  return ctx;
}
