// Evacuation Tasks and School Profile both show the task board, and the drawer keeps both mounted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { uniqueChannelName } from '../src/lib/realtime.ts';

test('two screens with the same subscription never share a channel', () => {
  const first = uniqueChannelName('tracker-orders-school1');
  const second = uniqueChannelName('tracker-orders-school1');
  assert.notEqual(first, second);
  assert.match(first, /^tracker-orders-school1-/);
});
