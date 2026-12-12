import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import net from 'node:net';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { performance } from 'node:perf_hooks';
import { createClockProbeTracker } from '../public/clock-sync.js';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() {
  const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const { port } = server.address(); await new Promise(resolve => server.close(resolve)); return port;
}
async function waitReady(base, child) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`server exited ${child.exitCode}`);
    try { if ((await fetch(`${base}/health`)).ok) return; } catch { /* startup */ }
    await wait(50);
  }
  throw new Error('local server failed to start');
}
function connect(base, room) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { Origin: base } });
  ws.inbox = []; ws.waiters = [];
  ws.on('message', raw => {
    const message = JSON.parse(raw.toString());
    const waiter = ws.waiters.find(entry => entry.predicate(message));
    if (waiter) { clearTimeout(waiter.timer); ws.waiters.splice(ws.waiters.indexOf(waiter), 1); waiter.resolve(message); }
    else ws.inbox.push(message);
  });
  ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', role: 'audience', room })));
  ws.next = (predicate, timeout = 2500) => {
    const index = ws.inbox.findIndex(predicate);
    if (index >= 0) return Promise.resolve(ws.inbox.splice(index, 1)[0]);
    return new Promise((resolve, reject) => {
      const entry = { predicate, resolve, timer: setTimeout(() => { ws.waiters.splice(ws.waiters.indexOf(entry), 1); reject(new Error('timed out waiting for protocol message')); }, timeout) };
      ws.waiters.push(entry);
    });
  };
  return ws;
}

test('real local WebSocket clock replies reject replay and old-connection samples', async t => {
  const port = await freePort(), base = `http://127.0.0.1:${port}`, authToken = randomBytes(32).toString('base64url');
  const child = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_BASE_URL: base, NODE_ENV: 'test', LIGHTSYNC_TEST_AUTH_TOKEN: authToken, LOG_LEVEL: 'error' }, stdio: 'ignore' });
  const sockets = [];
  t.after(async () => {
    for (const ws of sockets) if (ws.readyState < WebSocket.CLOSING) ws.terminate();
    if (child.exitCode === null) { child.kill(); await once(child, 'exit'); }
  });
  await waitReady(base, child);
  const asset = await fetch(`${base}/assets/clock-sync.js`);
  assert.equal(asset.status, 200, 'the audience production dependency is served by the local server');
  assert.match(await asset.text(), /createClockProbeTracker/);
  const reconnectAsset = await fetch(`${base}/assets/reconnect-policy.js`);
  assert.equal(reconnectAsset.status, 200);
  assert.match(await reconnectAsset.text(), /export function reconnectDelay/);
  const audienceModule = await fetch(`${base}/assets/audience.js`);
  const audienceSource = await audienceModule.text();
  assert.equal(audienceModule.status, 200);
  assert.match(audienceSource, /\/assets\/clock-sync\.js/);
  assert.match(audienceSource, /\/assets\/reconnect-policy\.js/);
  const createdResponse = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { origin: base, authorization: `Bearer ${authToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Clock protocol test' }) });
  assert.equal(createdResponse.status, 200);
  const created = await createdResponse.json();

  let first = connect(base, created.room.id); sockets.push(first);
  await once(first, 'open');
  await first.next(message => message.type === 'welcome');
  const tracker = createClockProbeTracker(), connectionA = tracker.beginConnection();
  const sendProbe = (ws, connection) => {
    const probeId = randomUUID(), clientSent = performance.now();
    assert.equal(tracker.issue({ probeId, clientSent, scope: 'room', now: clientSent, connection }), true);
    ws.send(JSON.stringify({ type: 'sync', probeId, clientSent }));
    return ws.next(message => message.type === 'sync' && message.probeId === probeId);
  };
  const promiseA = sendProbe(first, connectionA), promiseB = sendProbe(first, connectionA);
  const [wireA, wireB] = await Promise.all([promiseA, promiseB]);
  assert.equal(typeof wireA.serverReceived, 'number');
  assert.equal(wireA.clientSent >= 0, true);
  const acceptedB = tracker.accept(wireB, { connection: connectionA, receivedAt: performance.now() });
  assert.equal(acceptedB.ok, true, 'actual serialized server response B is accepted');
  const acceptedA = tracker.accept(wireA, { connection: connectionA, receivedAt: performance.now() });
  assert.equal(acceptedA.reason, 'stale', 'delayed actual response A cannot overwrite the fresher estimate');
  assert.equal(tracker.accept(wireB, { connection: connectionA, receivedAt: performance.now() }).reason, 'unknown-or-duplicate');

  first.close(); await once(first, 'close'); tracker.endConnection(connectionA);
  const second = connect(base, created.room.id); sockets.push(second);
  await once(second, 'open'); await second.next(message => message.type === 'welcome');
  const connectionB = tracker.beginConnection();
  const freshWire = await sendProbe(second, connectionB);
  assert.equal(tracker.accept(freshWire, { connection: connectionB, receivedAt: performance.now() }).ok, true);
  assert.equal(tracker.accept(wireA, { connection: connectionA, receivedAt: performance.now() }).reason, 'old-connection');
  assert.equal(tracker.stats.accepted, 2);
  second.close(); await once(second, 'close');
});
