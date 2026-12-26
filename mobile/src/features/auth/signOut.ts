import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Ends the sign-in on this phone only. Without a scope, Supabase signs the account out on every device,
 * and the web dashboard then shows empty lists because it is no longer signed in.
 * FIX vs PWA: the PWA's Sign Out only clears its own copy of the profile, not the Supabase session.
 */
export const signOutThisDevice = (auth: Pick<SupabaseClient['auth'], 'signOut'>) => auth.signOut({ scope: 'local' });
