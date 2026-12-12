import test from 'node:test';
import assert from 'node:assert/strict';
import { createTorchActuator } from '../public/torch-actuator.js';

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

test('a torch-off request during an in-flight torch-on is applied after it', async () => {
  const firstApply = deferred();
  let started;
  const hasStarted = new Promise(resolve => { started = resolve; });
  const calls = [];
  const track = {
    readyState: 'live',
    async applyConstraints(constraints) {
      const torch = constraints.advanced[0].torch;
      calls.push(torch);
      if (torch) {
        started();
        await firstApply.promise;
      }
    },
    stop() { this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator();
  actuator.attach(track);

  const turnOn = actuator.set(true);
  await hasStarted;
  const turnOff = actuator.set(false);
  firstApply.resolve();
  await Promise.all([turnOn, turnOff]);

  assert.deepEqual(calls, [true, false]);
  assert.equal(actuator.enabled, false);
  assert.equal(actuator.desired, false);
});

test('a failed torch constraint stops the camera track and reports fallback once', async () => {
  const error = new Error('torch constraint rejected');
  let stopped = false;
  const failures = [];
  const track = {
    readyState: 'live',
    async applyConstraints() { throw error; },
    stop() { stopped = true; this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator(failure => failures.push(failure));
  actuator.attach(track);

  await actuator.set(true);

  assert.equal(stopped, true);
  assert.deepEqual(failures, [error]);
  assert.equal(actuator.enabled, false);
  assert.equal(actuator.desired, false);
});

test('detach clears desired output while an on request is pending', async () => {
  const firstApply = deferred();
  let started;
  const hasStarted = new Promise(resolve => { started = resolve; });
  const calls = [];
  const track = {
    readyState: 'live',
    async applyConstraints(constraints) {
      const torch = constraints.advanced[0].torch;
      calls.push(torch);
      if (torch) {
        started();
        await firstApply.promise;
      }
    },
    stop() { this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator();
  actuator.attach(track);
  const turnOn = actuator.set(true);
  await hasStarted;

  const detached = actuator.detach();
  track.stop();
  firstApply.resolve();
  await turnOn;

  assert.equal(detached, track);
  assert.equal(actuator.enabled, false);
  assert.equal(actuator.desired, false);
});

test('a rejected best-effort torch-off during detach is handled', async () => {
  const track = {
    readyState: 'live',
    applyConstraints() { return Promise.reject(new Error('track already closing')); },
    stop() { this.readyState = 'ended'; },
  };
  const actuator = createTorchActuator();
  actuator.attach(track);

  assert.equal(actuator.detach(), track);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(actuator.enabled, false);
  assert.equal(actuator.desired, false);
});
