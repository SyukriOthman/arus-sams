// Signing out on the phone must not end the same account's sign-in on the web or on other phones.
import test from 'node:test';
import assert from 'node:assert/strict';
import { signOutThisDevice } from '../src/features/auth/signOut.ts';

test('sign out ends only the sign-in on this phone', async () => {
  const calls: unknown[] = [];
  await signOutThisDevice({
    signOut: async (options) => {
      calls.push(options);
      return { error: null };
    },
  });
  // Without a scope, Supabase signs the account out on every device.
  assert.deepEqual(calls, [{ scope: 'local' }]);
});
