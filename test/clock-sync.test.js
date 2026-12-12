import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { calculateClockSample, createClockProbeId, createClockProbeTracker, medianClockEstimate } from '../public/clock-sync.js';

function response(probeId, clientSent, { serverReceived = clientSent + 20, serverSent = serverReceived + 1 } = {}) {
  return { type: 'sync', probeId, clientSent, serverReceived, serverSent };
}

test('clock probe IDs remain UUIDs on LAN browsers without randomUUID', () => {
  const id = createClockProbeId({ getRandomValues(bytes) { bytes.fill(0x2a); return bytes; } });
  assert.match(id, /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i);
  assert.throws(() => createClockProbeId({}), /Secure random numbers are unavailable/);
});

test('clock estimator rejects an earlier probe after a later sample was accepted', () => {
  const tracker = createClockProbeTracker(), connection = tracker.beginConnection();
  const a = { probeId: randomUUID(), clientSent: 100, now: 100 };
  const b = { probeId: randomUUID(), clientSent: 200, now: 200 };
  assert.equal(tracker.issue(a), true);
  assert.equal(tracker.issue(b), true);

  const fresh = tracker.accept(response(b.probeId, b.clientSent, { serverReceived: 240, serverSent: 241 }), { connection, receivedAt: 250 });
  assert.equal(fresh.ok, true);
  const stale = tracker.accept(response(a.probeId, a.clientSent, { serverReceived: 10_000, serverSent: 10_001 }), { connection, receivedAt: 260 });
  assert.deepEqual(stale, { ok: false, reason: 'stale' });
  assert.equal(tracker.stats.accepted, 1);
  assert.equal(tracker.stats.stale, 1);
});

test('clock estimator accepts only one copy of each response and rejects unknown IDs', () => {
  const tracker = createClockProbeTracker(), connection = tracker.beginConnection();
  const probe = { probeId: randomUUID(), clientSent: 20, now: 20 };
  tracker.issue(probe);
  const wire = response(probe.probeId, probe.clientSent);
  assert.equal(tracker.accept(wire, { connection, receivedAt: 45 }).ok, true);
  assert.equal(tracker.accept(wire, { connection, receivedAt: 46 }).reason, 'unknown-or-duplicate');
  assert.equal(tracker.accept(response(randomUUID(), 30), { connection, receivedAt: 50 }).reason, 'unknown-or-duplicate');
});

test('clock estimator expires missing probes, bounds pending work, and permits later synchronization', () => {
  const tracker = createClockProbeTracker({ ttlMs: 100, maxPending: 2 }), connection = tracker.beginConnection();
  const first = { probeId: randomUUID(), clientSent: 1, now: 1 };
  const second = { probeId: randomUUID(), clientSent: 2, now: 2 };
  const third = { probeId: randomUUID(), clientSent: 3, now: 3 };
  assert.equal(tracker.issue(first), true);
  assert.equal(tracker.issue(second), true);
  assert.equal(tracker.issue(third), false);
  assert.equal(tracker.pendingCount, 2);
  const next = { probeId: randomUUID(), clientSent: 102, now: 102 };
  assert.equal(tracker.issue(next), true, 'expired pending probes free bounded capacity');
  assert.equal(tracker.stats.expired, 2);
  assert.equal(tracker.pendingCount, 1);
  assert.equal(tracker.accept(response(next.probeId, next.clientSent), { connection, receivedAt: 130 }).ok, true);
});

test('clock estimator rejects a response from an earlier WebSocket generation', () => {
  const tracker = createClockProbeTracker();
  const oldConnection = tracker.beginConnection();
  const oldProbe = { probeId: randomUUID(), clientSent: 100, now: 100 };
  tracker.issue(oldProbe, { connection: oldConnection });
  assert.equal(tracker.endConnection(oldConnection), true);
  const currentConnection = tracker.beginConnection();
  const freshProbe = { probeId: randomUUID(), clientSent: 200, now: 200 };
  tracker.issue(freshProbe, { connection: currentConnection });
  assert.equal(tracker.accept(response(freshProbe.probeId, freshProbe.clientSent), { connection: currentConnection, receivedAt: 230 }).ok, true);
  assert.equal(tracker.accept(response(oldProbe.probeId, oldProbe.clientSent), { connection: oldConnection, receivedAt: 240 }).reason, 'old-connection');
  assert.equal(tracker.stats.accepted, 1);
});

test('clock estimator rejects malformed IDs, mismatched timestamps, invalid and excessive timing', () => {
  const tracker = createClockProbeTracker(), connection = tracker.beginConnection();
  const p = { probeId: randomUUID(), clientSent: 100, now: 100 };
  tracker.issue(p);
  assert.equal(tracker.accept({ ...response(p.probeId, p.clientSent), probeId: 'wrong' }, { connection, receivedAt: 110 }).reason, 'invalid-id');
  assert.equal(tracker.accept(response(p.probeId, 101), { connection, receivedAt: 110 }).reason, 'timestamp-mismatch');
  assert.equal(tracker.accept(response(p.probeId, p.clientSent, { serverReceived: -1 }), { connection, receivedAt: 110 }).reason, 'invalid-timing');
  assert.equal(tracker.accept(response(p.probeId, p.clientSent, { serverReceived: 4000, serverSent: 4001 }), { connection, receivedAt: 4100 }).reason, 'invalid-timing');
  assert.equal(tracker.pendingCount, 1, 'invalid responses do not consume a legitimate pending probe');
  assert.equal(tracker.accept(response(p.probeId, p.clientSent), { connection, receivedAt: 130 }).ok, true);
  assert.equal(calculateClockSample({ clientSent: 10, serverReceived: 15, serverSent: 14, receivedAt: 20 }), null);
  assert.equal(calculateClockSample({ clientSent: 10, serverReceived: 15, serverSent: 16, receivedAt: 5 }), null);
  assert.equal(calculateClockSample({ clientSent: Number.NaN, serverReceived: 15, serverSent: 16, receivedAt: 20 }), null);
});

test('median estimate is robust to one extreme accepted network sample', () => {
  assert.deepEqual(medianClockEstimate([
    { rtt: 10, offset: 2 }, { rtt: 11, offset: 3 }, { rtt: 12, offset: 4 },
    { rtt: 2000, offset: 9999 },
  ]), { rtt: 11.5, offset: 3.5, samples: 4 });
});
