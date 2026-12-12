import test from 'node:test';
import assert from 'node:assert/strict';
import { createAudienceStateGate, dispatchAudienceStateMessage } from '../public/audience-state-gate.js';

const state = (overrides = {}) => ({ id: '123456', instance: 'room-instance-a', epoch: 1, sequence: 1, status: 'running', torchEnabled: true, ...overrides });

test('equal-version identical duplicate is safely ignored and conflicting state is rejected', () => {
  const gate = createAudienceStateGate('123456', 'room-instance-a');
  const active = state();
  assert.equal(gate.accept(JSON.parse(JSON.stringify(active))), true);
  assert.equal(gate.accept(JSON.parse(JSON.stringify(active))), false);
  assert.equal(gate.inspect(JSON.parse(JSON.stringify(active))), 'duplicate');
  assert.equal(gate.accept(state({ status: 'blackout', torchEnabled: false })), false);
  assert.equal(gate.current.status, 'running');
});

test('rejects older sequence and older epoch but accepts legitimate later show epoch', () => {
  const gate = createAudienceStateGate('123456', 'room-instance-a');
  assert.equal(gate.accept(state({ sequence: 12 })), true);
  assert.equal(gate.accept(state({ sequence: 11, status: 'blackout' })), false);
  assert.equal(gate.accept(state({ epoch: 2, sequence: 11, status: 'running' })), false, 'a new epoch cannot regress the room-wide sequence');
  assert.equal(gate.accept(state({ epoch: 0, sequence: 99 })), false);
  assert.equal(gate.accept(state({ epoch: 2, sequence: 13, status: 'running' })), true);
});

test('rejects wrong room, recreated room instance, and malformed version fields', () => {
  const gate = createAudienceStateGate('123456', 'room-instance-a');
  assert.equal(gate.accept(state()), true);
  assert.equal(gate.accept(state({ instance: 'room-instance-b', sequence: 99 })), false);
  assert.equal(gate.accept(state({ id: '654321', sequence: 100 })), false);
  for (const patch of [{ sequence: -1 }, { sequence: 1.5 }, { sequence: Number.MAX_SAFE_INTEGER + 1 }, { sequence: '2' }, { epoch: -1 }, { epoch: undefined }, { instance: '' }]) {
    assert.equal(gate.accept(state({ sequence: 101, ...patch })), false);
  }
});

test('bootstrap instance identity rejects a stale first snapshot before current state arrives', () => {
  const gate = createAudienceStateGate('123456', 'current-instance');
  assert.equal(gate.accept(state({ instance: 'expired-instance', sequence: 900 })), false);
  assert.equal(gate.current, null);
  assert.equal(gate.accept(state({ instance: 'current-instance', sequence: 1 })), true);
});

test('versioned bootstrap rejects a prior show snapshot before the new welcome arrives', () => {
  const gate = createAudienceStateGate('123456', 'room-instance-a', { epoch: 4, sequence: 40 });
  assert.equal(gate.accept(state({ epoch: 3, sequence: 39, status: 'running' })), false);
  assert.equal(gate.current, null);
  assert.equal(gate.accept(state({ epoch: 4, sequence: 41, status: 'idle', torchEnabled: false })), true);
});

test('state dispatch rejects conflicting envelopes and ignores identical duplicates without rendering', () => {
  const gate = createAudienceStateGate('123456', 'room-instance-a');
  const rendered = [];
  const envelope = { type: 'welcome', state: state({ sequence: 1 }) };
  assert.equal(dispatchAudienceStateMessage(envelope, gate, null, value => rendered.push(value)), true);
  assert.equal(dispatchAudienceStateMessage({ type: 'show-plan', state: state({ sequence: 1, status: 'blackout' }) }, gate, null, value => rendered.push(value)), false);
  assert.equal(dispatchAudienceStateMessage(JSON.parse(JSON.stringify(envelope)), gate, null, value => rendered.push(value)), false);
  assert.equal(rendered.length, 1);
});
