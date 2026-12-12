import test from 'node:test';
import assert from 'node:assert/strict';
import { reconnectDelay } from '../public/reconnect-policy.js';

test('audience reconnect delay grows with bounded jitter and never exceeds the cap', () => {
  assert.equal(reconnectDelay(0, () => 0), 800);
  assert.equal(reconnectDelay(0, () => 1), 1200);
  assert.equal(reconnectDelay(1, () => 0.5), 2000);
  assert.equal(reconnectDelay(50, () => 0.5), 15000);
  assert.ok(reconnectDelay(-4, () => 0.5) >= 800);
});
