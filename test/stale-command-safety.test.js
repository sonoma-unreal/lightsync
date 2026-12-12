import test from 'node:test';
import assert from 'node:assert/strict';
import { createTorchActuator } from '../public/torch-actuator.js';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('latest emergency off wins over delayed and duplicated torch-on requests', async () => {
  const delayedOn = deferred();
  const calls = [];
  const track = {
    readyState: 'live',
    async applyConstraints({ advanced: [{ torch }] }) {
      calls.push(torch);
      if (torch && calls.filter(Boolean).length === 1) await delayedOn.promise;
    },
    stop() { this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator();
  actuator.attach(track);

  const staleOn = actuator.set(true);
  await new Promise(resolve => setImmediate(resolve));
  const emergencyOff = actuator.set(false);
  const duplicateStaleOn = actuator.set(true);
  const finalOff = actuator.set(false);
  delayedOn.resolve();
  await Promise.all([staleOn, emergencyOff, duplicateStaleOn, finalOff]);

  assert.deepEqual(calls, [true, false]);
  assert.equal(actuator.desired, false);
  assert.equal(actuator.enabled, false);
});

test('detaching an old track prevents its delayed activation from affecting a replacement track', async () => {
  const delayedOn = deferred();
  const oldCalls = [];
  const oldTrack = {
    readyState: 'live',
    async applyConstraints({ advanced: [{ torch }] }) {
      oldCalls.push(torch);
      if (torch) await delayedOn.promise;
    },
    stop() { this.readyState = 'ended'; },
  };
  const newCalls = [];
  const newTrack = {
    readyState: 'live',
    async applyConstraints({ advanced: [{ torch }] }) { newCalls.push(torch); },
    stop() { this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator();
  actuator.attach(oldTrack);
  const pendingOldOn = actuator.set(true);
  await new Promise(resolve => setImmediate(resolve));
  actuator.detach();
  oldTrack.stop();
  actuator.attach(newTrack);
  delayedOn.resolve();
  await pendingOldOn;

  assert.deepEqual(oldCalls, [true, false, false]);
  assert.deepEqual(newCalls, []);
  assert.equal(actuator.desired, false);
  assert.equal(actuator.enabled, false);
});
