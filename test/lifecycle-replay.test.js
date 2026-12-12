import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { createAudienceStateGate, dispatchAudienceStateMessage } from '../public/audience-state-gate.js';
import { showStateAt } from '../public/safety.js';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

const { privateKey, publicKey } = await generateKeyPair('EdDSA');
const publicJwk = { ...await exportJWK(publicKey), kid: 'lifecycle-test-key', use: 'sig', alg: 'EdDSA' };

async function freePort() {
  const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const port = server.address().port; await new Promise(resolve => server.close(resolve)); return port;
}
function connect(base, role, room, token) {
  const ws = new WebSocket(base.replace('http', 'ws') + '/ws', { headers: { Origin: base } });
  ws.messages = []; ws.waiters = []; ws.closeInfo = null; ws.on('close', (code, reason) => { ws.closeInfo = { code, reason: reason.toString() }; });
  ws.on('message', raw => {
    const message = JSON.parse(raw.toString());
    Object.defineProperty(message, 'wire', { value: raw.toString() });
    const waiter = ws.waiters.find(item => item.test(message));
    if (waiter) { clearTimeout(waiter.timer); ws.waiters.splice(ws.waiters.indexOf(waiter), 1); waiter.resolve(message); }
    else ws.messages.push(message);
  });
  return new Promise((resolve, reject) => {
    ws.once('error', reject);
    ws.once('open', () => {
      ws.hello = role === 'audience'
        ? { type: 'hello', role, room, reconnectToken: token || '' }
        : { type: 'hello', role, room, token };
      ws.send(JSON.stringify(ws.hello)); resolve(ws);
    });
  });
}
function next(ws, test, label = 'lifecycle message', timeout = 3000) {
  const index = ws.messages.findIndex(test);
  if (index >= 0) return Promise.resolve(ws.messages.splice(index, 1)[0]);
  return new Promise((resolve, reject) => {
    const waiter = { test, resolve, timer: setTimeout(() => reject(new Error(`timed out waiting for ${label}; hello=${JSON.stringify(ws.hello)} close=${JSON.stringify(ws.closeInfo)} queued=${JSON.stringify(ws.messages)}`)), timeout) };
    ws.waiters.push(waiter);
  });
}
async function hostToken(issuer) {
  return new SignJWT({ email: 'lifecycle@example.test', emailVerified: true, name: 'Lifecycle Test' })
    .setProtectedHeader({ alg: 'EdDSA', kid: publicJwk.kid }).setSubject('lifecycle-subject')
    .setIssuer(issuer).setAudience(issuer).setIssuedAt().setExpirationTime('5m').sign(privateKey);
}

test('show A replay cannot affect show B or a recreated room through serialized audience state', async t => {
  const port = await freePort(), base = `http://127.0.0.1:${port}`, roomId = '123456';
  const auth = createServer((req, res) => {
    if (req.url === '/db/.well-known/jwks.json') { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ keys: [publicJwk] })); return; }
    req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ data: { ok: true } }));
  });
  auth.listen(0, '127.0.0.1'); await once(auth, 'listening');
  const authBase = `http://127.0.0.1:${auth.address().port}/db`;
  const child = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_BASE_URL: base, NODE_ENV: 'test', LIGHTSYNC_TEST_ROOM_ID: roomId, LIGHTSYNC_TEST_ROOM_TTL_MS: '15000', NEON_AUTH_BASE_URL: authBase, NEON_AUTH_JWKS_URL: `${authBase}/.well-known/jwks.json`, GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', GOOGLE_CALLBACK_URL: '' }, stdio: 'ignore' });
  t.after(async () => { child.kill(); await new Promise(resolve => auth.close(resolve)); });
  const readyUntil = Date.now() + 8000;
  while (Date.now() < readyUntil) { if (child.exitCode !== null) throw new Error(`server exited (${child.exitCode})`); try { if ((await fetch(`${base}/health`)).ok) break; } catch {} await new Promise(resolve => setTimeout(resolve, 25)); }

  const createRoom = async name => {
    const response = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base, authorization: `Bearer ${await hostToken(new URL(authBase).origin)}` }, body: JSON.stringify({ name }) });
    assert.equal(response.status, 200); return response.json();
  };
  const roomA = await createRoom('Room A');
  const lookupA = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  assert.equal(lookupA.room.instance, roomA.room.instance);
  const operatorA = await connect(base, 'operator', roomId, roomA.token);
  await next(operatorA, message => message.type === 'welcome', 'operator welcome');
  operatorA.send(JSON.stringify({ type: 'command', command: 'groups', groups: ['North', 'South'], commandId: 1 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'groups', 'configure audience sections');
  const audienceA = await connect(base, 'audience', roomId);
  const welcomeA = await next(audienceA, message => message.type === 'welcome', 'welcome');
  operatorA.send(JSON.stringify({ type: 'command', command: 'sync-start', commandId: 2 }));
  const syncAck = await next(operatorA, message => (message.type === 'ack' || message.type === 'error') && message.command === 'sync-start'); assert.equal(syncAck.type, 'ack', syncAck.message);
  const syncA = await next(audienceA, message => message.state?.syncTest?.active, 'active sync state');
  audienceA.send(JSON.stringify({ type: 'confirm-sync', testId: syncA.state.syncTest.testId, groupIndex: 0 }));
  const joinedA = await next(audienceA, message => message.type === 'joined');
  operatorA.send(JSON.stringify({ type: 'command', command: 'sync-stop', commandId: 3 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'sync-stop', 'sync-stop ack');
  operatorA.send(JSON.stringify({ type: 'command', command: 'start', commandId: 4 }));
  const activeA = await next(audienceA, message => message.state?.status === 'running');
  const planA = { durationMs: 60_000, cues: [{ at: 0, effect: 'pulse', rate: 1, screenColor: '#ff315a', accentColor: '#ffd21f', group: null }] };
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'effect', effect: 'pulse', rate: 1, commandId: 5 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'effect', 'show A pattern ack');
  const patternA = await next(audienceA, message => message.type === 'state' && message.state?.effect === 'pulse', 'show A pattern state');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'section-effect', groupIndex: 0, effect: 'beacon', rate: 0.8, screenColor: '#ff315a', accentColor: '#ffd21f', commandId: 6 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'section-effect', 'show A section effect ack');
  const sectionA = await next(audienceA, message => message.type === 'state' && message.state?.sectionEffects?.[0]?.effect === 'beacon', 'show A section state');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'show-plan', plan: planA, commandId: 7 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'show-plan', 'show A plan ack');
  const cueA = await next(audienceA, message => message.state?.showPlan?.cues?.[0]?.screenColor === '#ff315a', 'show A cue snapshot');
  const oldSnapshots = [welcomeA.state, syncA.state, joinedA.state, activeA.state, patternA.state, sectionA.state, cueA.state].map(value => JSON.parse(JSON.stringify(value)));
  const sameRoomGate = createAudienceStateGate(roomId, lookupA.room.instance, { epoch: lookupA.room.epoch, sequence: lookupA.room.sequence });
  const outputCallbacks = [];
  const acceptedEvents = [];
  const dispatch = (gate, envelope) => dispatchAudienceStateMessage(envelope, gate, null, snapshot => {
    acceptedEvents.push({ type: envelope.type, sequence: snapshot.sequence });
    if (snapshot.status === 'running' && snapshot.torchEnabled) {
      const visual = showStateAt(snapshot, snapshot.startedAt + (snapshot.showPlan?.anchorMs || 0) + 1, 0);
      outputCallbacks.push({ effect: visual.effect, color: visual.screenColor, sequence: snapshot.sequence });
    }
  });
  const showAEnvelopes = [welcomeA, syncA, joinedA, activeA, patternA, sectionA, cueA].map(message => JSON.parse(message.wire));
  for (const envelope of showAEnvelopes) assert.equal(dispatch(sameRoomGate, envelope), true);
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'stop', commandId: 8 }));
  const idleA = await next(audienceA, message => message.type === 'stop' && message.state?.status === 'idle', 'show A idle state');
  assert.equal(dispatch(sameRoomGate, JSON.parse(idleA.wire)), true);
  const closedAudience = new Promise(resolve => audienceA.once('close', resolve));
  audienceA.close(); await closedAudience;
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'sync-start', commandId: 9 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'sync-start', 'show B sync start');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'sync-stop', commandId: 10 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'sync-stop', 'show B sync complete');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'start', commandId: 11 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'start', 'show B start acknowledgement');
  const activeB = await next(operatorA, message => message.type === 'state' && message.state?.status === 'running' && message.state.sequence > idleA.state.sequence, 'show B active snapshot');
  const planB = { durationMs: 60_000, cues: [{ at: 0, effect: 'beacon', rate: 0.7, screenColor: '#21c3e8', accentColor: '#a855f7', group: null }] };
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'sections-reset', commandId: 12 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'sections-reset', 'show B section reset');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'torch', enabled: true, commandId: 13 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'torch', 'show B output enable');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'show-plan', plan: planB, commandId: 14 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'show-plan', 'show B plan ack');
  const cueB = await next(operatorA, message => message.type === 'show-plan' && message.state?.showPlan?.cues?.[0]?.screenColor === '#21c3e8', 'show B cue envelope');
  const cueBState = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${roomA.token}` } })).json();
  assert.ok(activeB.state.epoch > idleA.state.epoch, 'show B starts in a newer lifecycle epoch');
  assert.equal(patternA.type, 'state', 'pattern changes use the sequenced state envelope');
  assert.equal(sectionA.type, 'state', 'section changes use the sequenced state envelope');
  assert.equal(cueB.type, 'show-plan', 'show B cue plan uses the dedicated sequenced envelope');
  assert.ok(cueB.state.sequence > activeB.state.sequence, 'show B cue follows its start snapshot');
  assert.equal(cueBState.state.showPlan.cues[0].screenColor, '#21c3e8');
  assert.ok(cueBState.state.sequence > cueA.state.sequence, 'room sequence must progress across show restart');
  assert.ok(cueBState.state.epoch > cueA.state.epoch, 'lifecycle epoch must progress across show restart');
  const lookupBeforeWelcome = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  const freshGate = createAudienceStateGate(roomId, lookupBeforeWelcome.room.instance, { epoch: lookupBeforeWelcome.room.epoch, sequence: lookupBeforeWelcome.room.sequence });
  let freshOutputCount = 0;
  const observeFresh = envelope => dispatchAudienceStateMessage(envelope, freshGate, null, snapshot => { if (snapshot.status === 'running' && snapshot.torchEnabled) freshOutputCount++; });
  for (const old of [...showAEnvelopes].reverse()) assert.equal(observeFresh(old), false, 'A snapshots are below the B lookup version even before B welcome');
  assert.equal(freshOutputCount, 0);
  const audienceB = await connect(base, 'audience', roomId, joinedA.reconnectToken);
  const welcomeB = await next(audienceB, message => message.type === 'welcome', 'show B reconnect welcome');
  assert.equal(welcomeB.audienceIndex !== null, true, 'the real reconnect token restores this audience session');
  const welcomeBWire = JSON.parse(welcomeB.wire);
  assert.equal(welcomeBWire.state.status, 'running');
  assert.equal(welcomeBWire.state.showPlan.cues[0].screenColor, '#21c3e8', 'reconnect bootstrap includes B timeline');
  assert.equal(dispatch(sameRoomGate, welcomeBWire), true);
  assert.equal(dispatch(freshGate, welcomeBWire), true);
  const callbacksAfterWelcome = outputCallbacks.length;
  assert.equal(dispatch(sameRoomGate, welcomeBWire), false, 'identical equal-version welcome duplicate is ignored');
  assert.equal(outputCallbacks.length, callbacksAfterWelcome, 'identical duplicate does not repeat output activation');

  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'effect', effect: 'pulse', rate: 1, commandId: 15 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'effect', 'B effect update ack');
  const validBUpdate = await next(audienceB, message => message.type === 'state' && message.state?.status === 'running' && message.state.sequence > welcomeBWire.state.sequence, 'B audience state update');
  assert.equal(dispatch(sameRoomGate, JSON.parse(validBUpdate.wire)), true, 'a legitimate B update is accepted after reconnect');
  const callbacksAfterValidBUpdate = outputCallbacks.length;
  for (const stale of [...showAEnvelopes].reverse()) assert.equal(dispatch(sameRoomGate, stale), false, 'replayed show A envelope is rejected after B reconnect');
  assert.equal(outputCallbacks.length, callbacksAfterValidBUpdate, 'duplicate and stale messages must not invoke output callbacks');
  await new Promise(resolve => setTimeout(resolve, 60));
  operatorA.send(JSON.stringify({ type: 'command', command: 'show-plan', plan: planB, commandId: 16 }));
  await next(operatorA, message => message.type === 'ack' && message.command === 'show-plan', 'B cue update ack');
  const liveCueB = await next(audienceB, message => message.type === 'show-plan' && message.state?.sequence > validBUpdate.state.sequence, 'B audience cue update');
  assert.equal(dispatch(sameRoomGate, JSON.parse(liveCueB.wire)), true, 'valid B cue is accepted after stale replay');
  const visualB = showStateAt(sameRoomGate.current, sameRoomGate.current.startedAt + (sameRoomGate.current.showPlan?.anchorMs || 0) + 1, 0);
  assert.equal(visualB.effect, 'beacon', 'the accepted B timeline remains the active effect');
  assert.ok(outputCallbacks.some(callback => callback.effect === 'beacon'), 'accepted show B state invoked the effect output observer');
  assert.ok(acceptedEvents.some(event => event.type === 'show-plan'), 'serialized show-plan event reached accepted state processing');
  const callbackCountAfterB = outputCallbacks.length;
  for (const stale of [...showAEnvelopes].reverse()) assert.equal(dispatch(sameRoomGate, stale), false, 'duplicate replay of show A snapshot remains rejected');
  assert.equal(outputCallbacks.length, callbackCountAfterB, 'no stale A replay invokes output callbacks');
  assert.equal(sameRoomGate.current.status, 'running');

  const expired = new Promise(resolve => audienceB.once('close', resolve));
  const expiryDeadline = Date.now() + 25000;
  while (Date.now() < expiryDeadline) {
    const lookup = await fetch(`${base}/api/rooms/${roomId}`);
    if (lookup.status === 404) break;
    await new Promise(resolve => setTimeout(resolve, 30));
  }
  assert.equal((await fetch(`${base}/api/rooms/${roomId}`)).status, 404, 'expiry sweep must remove the room');
  await expired;

  const roomB = await createRoom('Room B');
  const lookupB = await (await fetch(`${base}/api/rooms/${roomId}`)).json();
  assert.notEqual(roomB.room.instance, roomA.room.instance);
  assert.equal(lookupB.room.instance, roomB.room.instance);
  const gate = createAudienceStateGate(roomId, lookupB.room.instance, { epoch: lookupB.room.epoch, sequence: lookupB.room.sequence });
  let mockedOutputActive = false;
  const deliver = snapshot => { if (!gate.accept(snapshot)) return false; mockedOutputActive = snapshot.status === 'running' && snapshot.torchEnabled; return true; };
  for (const old of oldSnapshots) assert.equal(deliver(old), false, 'room A message before room B bootstrap state must be rejected');
  const audienceC = await connect(base, 'audience', roomId);
  const welcomeC = await next(audienceC, message => message.type === 'welcome', 'welcome');
  assert.equal(deliver(JSON.parse(welcomeC.wire).state), true);
  assert.equal(mockedOutputActive, false);
  for (const old of oldSnapshots) assert.equal(deliver(old), false, 'room A message after room B state must be rejected');
  assert.equal(gate.current.instance, roomB.room.instance);
  assert.equal(mockedOutputActive, false);

  const reconnectB = await connect(base, 'audience', roomId, joinedA.reconnectToken);
  const oldTokenWelcome = await next(reconnectB, message => message.type === 'welcome', 'welcome');
  assert.equal(oldTokenWelcome.audienceIndex, null, 'old room reconnect token must not restore confirmed audience authority');
  assert.equal(oldTokenWelcome.state.instance, roomB.room.instance);
  for (const socket of [audienceC, reconnectB, operatorA]) socket.close();
});
