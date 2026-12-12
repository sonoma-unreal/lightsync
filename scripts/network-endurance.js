import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import net from 'node:net';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';
import { createAudienceStateGate, dispatchAudienceStateMessage } from '../public/audience-state-gate.js';
import { showStateAt } from '../public/safety.js';

const durationMs = Number(process.env.ENDURANCE_MINUTES || 30) * 60_000;
if (!Number.isFinite(durationMs) || durationMs < 0.1 * 60_000 || durationMs > 60 * 60_000) throw new Error('ENDURANCE_MINUTES must be between 0.1 and 60; only runs of at least 30 minutes satisfy the endurance requirement');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const percentile = (values, p) => { const sorted = [...values].sort((a, b) => a - b); return sorted.length ? Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(2)) : null; };
const mib = value => Number((value / 1024 / 1024).toFixed(2));
async function freePort() { const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening'); const { port } = server.address(); await new Promise(resolve => server.close(resolve)); return port; }
async function waitReady(base, child) { const deadline = Date.now() + 10_000; while (Date.now() < deadline) { if (child.exitCode !== null) throw new Error(`server exited ${child.exitCode}`); try { if ((await fetch(`${base}/health`)).ok) return; } catch {} await delay(50); } throw new Error('server failed to start'); }

let unexpectedRejections = 0;
const onUnhandled = error => { unexpectedRejections++; process.stderr.write(`unhandledRejection: ${error?.stack || error}\n`); };
process.on('unhandledRejection', onUnhandled);
const port = await freePort(), base = `http://127.0.0.1:${port}`, authToken = randomBytes(32).toString('base64url');
const child = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_BASE_URL: base, NODE_ENV: 'test', LIGHTSYNC_TEST_AUTH_TOKEN: authToken, MAX_AUDIENCE_PER_ROOM: '1000', LOG_LEVEL: 'error' }, stdio: 'ignore' });
const rooms = [], clients = [];
const samples = { memoryMiB: [], cpuPercentOneCore: [], eventLoopMaxMs: [], clockRttMs: [], clockOffsetMs: [], cueErrorMs: [], reconnectSnapshotMs: [], acceptedStates: 0, rejectedStates: 0, evaluatorTicks: 0, plansObserved: 0, runningEvaluations: 0, cueTransitions: 0, reconnects: 0, blackoutCycles: 0, syncProbes: 0, failedProbes: 0 };
let startedWall = 0, baselineProcess = null, previousHealth = null, lastMetricsAt = 0, monitorTimer = 0, evaluatorTimer = 0, clockTimer = 0, cueTimers = [];

function waitMessage(ws, predicate, timeoutMs = 5000) {
  const index = ws.inbox.findIndex(predicate);
  if (index >= 0) return Promise.resolve(ws.inbox.splice(index, 1)[0]);
  return new Promise((resolve, reject) => {
    const waiter = { predicate, resolve, timer: setTimeout(() => { ws.waiters.splice(ws.waiters.indexOf(waiter), 1); reject(new Error('protocol response timed out')); }, timeoutMs) };
    ws.waiters.push(waiter);
  });
}
function openOperator(room) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { Origin: base } });
  ws.inbox = []; ws.waiters = [];
  ws.on('message', raw => { let message; try { message = JSON.parse(raw.toString()); } catch { return; } const waiter = ws.waiters.find(item => item.predicate(message)); if (waiter) { ws.waiters.splice(ws.waiters.indexOf(waiter), 1); clearTimeout(waiter.timer); waiter.resolve(message); } else ws.inbox.push(message); });
  ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', role: 'operator', room: room.room.id, token: room.token })));
  return ws;
}
function openAudience(room, record, reconnectToken = '') {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { Origin: base } });
  ws.inbox = []; ws.waiters = [];
  ws.on('message', raw => {
    let message; try { message = JSON.parse(raw.toString()); } catch { return; }
    if (message.type === 'sync' && message.probeId) {
      const pending = record.probes?.get(message.probeId);
      if (pending) {
        clearTimeout(pending.timer); record.probes.delete(message.probeId);
        const receivedAt = performance.now(), rtt = (receivedAt - pending.clientSent) - (message.serverSent - message.serverReceived), offset = ((message.serverReceived - pending.clientSent) + (message.serverSent - receivedAt)) / 2;
        if (Number.isFinite(rtt) && rtt >= 0 && rtt <= 2000 && Number.isFinite(offset)) { samples.clockRttMs.push(rtt); samples.clockOffsetMs.push(offset); record.offset = offset; }
      }
    }
    if (message.state) {
      const accepted = dispatchAudienceStateMessage(message, record.gate, null, state => { record.state = !Object.hasOwn(state, 'showPlan') && record.state ? { ...state, showPlan: record.state.showPlan } : state; samples.acceptedStates++; });
      if (!accepted) samples.rejectedStates++;
    }
    const waiter = ws.waiters.find(item => item.predicate(message));
    if (waiter) { ws.waiters.splice(ws.waiters.indexOf(waiter), 1); clearTimeout(waiter.timer); waiter.resolve(message); }
    else ws.inbox.push(message);
  });
  ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', role: 'audience', room: room.room.id, reconnectToken })));
  ws.once('close', () => { if (record.ws === ws) record.connected = false; });
  record.ws = ws; record.connected = false;
  return ws;
}
function createPlan(variant = 0) {
  const colors = ['#20c9e9', '#a855f7', '#36d399', '#f97316', '#e879f9', '#facc15'];
  return { durationMs: 600_000, cues: Array.from({ length: 24 }, (_, index) => ({ at: index * 20_000, effect: ['pulse', 'heartbeat', 'wave', 'ripple'][index % 4], rate: 0.7, screenColor: colors[(index + variant) % colors.length], accentColor: colors[(index + variant + 2) % colors.length], group: null })) };
}
async function command(room, action, extra = {}) {
  const response = await fetch(`${base}/api/operator/command`, { method: 'POST', headers: { authorization: `Bearer ${room.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ command: action, ...extra, commandId: ++room.commandId }) });
  if (!response.ok) throw new Error(`room ${room.index}: ${action} failed ${response.status} ${await response.text()}`);
  return response.json();
}
async function createRoom(index) {
  const response = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { origin: base, authorization: `Bearer ${authToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: `Endurance ${index}` }) });
  if (!response.ok) throw new Error(`room create failed ${response.status}`);
  const created = await response.json(), room = { index, room: created.room, token: created.token, commandId: 0, clients: [], operator: null, heartbeat: 0 };
  room.operator = openOperator(room); await once(room.operator, 'open'); await waitMessage(room.operator, message => message.type === 'welcome');
  room.heartbeat = setInterval(() => { if (room.operator?.readyState === WebSocket.OPEN) room.operator.send(JSON.stringify({ type: 'heartbeat' })); }, 10_000);
  for (let i = 0; i < 6; i++) {
    const record = { room, index: i, gate: createAudienceStateGate(room.room.id, room.room.instance, { epoch: room.room.epoch, sequence: room.room.sequence }), state: null, connected: false, token: '' };
    const ws = openAudience(room, record); clients.push(record); room.clients.push(record); await once(ws, 'open'); const welcome = await waitMessage(ws, message => message.type === 'welcome'); record.connected = true; record.offset = welcome.serverNow - performance.now();
  }
  await command(room, 'sync-start');
  let status = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${room.token}` } })).json();
  const joinWaiters = room.clients.map(record => waitMessage(record.ws, message => message.type === 'joined', 10_000));
  for (const record of room.clients) record.ws.send(JSON.stringify({ type: 'confirm-sync', testId: status.state.syncTest.testId }));
  const joined = await Promise.all(joinWaiters);
  room.clients.forEach((record, i) => { record.token = joined[i].reconnectToken; });
  await command(room, 'show-plan', { plan: createPlan(index) });
  await command(room, 'torch', { enabled: true });
  await command(room, 'start');
  return room;
}
async function reconnectRecord(record) {
  const previous = record.ws;
  if (previous && previous.readyState < WebSocket.CLOSING) { await new Promise(resolve => { previous.once('close', resolve); previous.terminate(); }); }
  const room = record.room, ws = openAudience(room, record, record.token), opened = performance.now();
  await once(ws, 'open'); const welcome = await waitMessage(ws, message => message.type === 'welcome', 10_000);
  record.connected = true; record.offset = welcome.serverNow - performance.now(); samples.reconnectSnapshotMs.push(performance.now() - opened); samples.reconnects++;
  return welcome;
}
async function safeBlackoutCycle(room) {
  await command(room, 'blackout');
  for (const record of room.clients) {
    const ws = record.ws;
    if (ws?.readyState < WebSocket.CLOSING) await new Promise(resolve => { ws.once('close', resolve); ws.terminate(); });
  }
  await command(room, 'clear-blackout'); await command(room, 'sync-start');
  const current = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${room.token}` } })).json();
  const welcomes = [];
  for (const record of room.clients) {
    const ws = openAudience(room, record, record.token); await once(ws, 'open');
    const welcome = await waitMessage(ws, message => message.type === 'welcome'); record.connected = true; record.offset = welcome.serverNow - performance.now(); welcomes.push(welcome);
  }
  const joins = room.clients.map(record => waitMessage(record.ws, message => message.type === 'joined', 10_000));
  for (const record of room.clients) record.ws.send(JSON.stringify({ type: 'confirm-sync', testId: current.state.syncTest.testId }));
  const results = await Promise.all(joins); room.clients.forEach((record, index) => { record.token = results[index].reconnectToken; });
  await command(room, 'show-plan', { plan: createPlan(samples.blackoutCycles + room.index) });
  await command(room, 'torch', { enabled: true }); await command(room, 'start'); samples.blackoutCycles++;
}
function sendProbe(record) {
  const ws = record.ws;
  if (!record.connected || ws?.readyState !== WebSocket.OPEN) return;
  const probeId = randomUUID(), clientSent = performance.now();
  const timer = setTimeout(() => { record.probes?.delete(probeId); samples.failedProbes++; }, 2500);
  record.probes ||= new Map(); record.probes.set(probeId, { clientSent, timer });
  ws.send(JSON.stringify({ type: 'sync', probeId, clientSent }));
  samples.syncProbes++;
}

try {
  await waitReady(base, child);
  for (let index = 0; index < 2; index++) rooms.push(await createRoom(index + 1));
  startedWall = Date.now(); baselineProcess = (await (await fetch(`${base}/health`)).json()).process; previousHealth = { at: performance.now(), user: baselineProcess.cpuUserMicros, system: baselineProcess.cpuSystemMicros };
  const startedMono = performance.now(), end = startedMono + durationMs;
  evaluatorTimer = setInterval(() => {
    const now = performance.now();
    for (const record of clients) {
      if (!record.connected || !Number.isFinite(record.offset)) continue;
      samples.evaluatorTicks++;
      if (record.state?.showPlan) samples.plansObserved++;
      if (record.state?.status === 'running') samples.runningEvaluations++;
      if (!record.state?.showPlan) continue;
      const visual = showStateAt(record.state, now + record.offset);
      if (visual?.status === 'running' && visual.startedAt !== record.lastCueAt) {
        if (record.lastCueAt !== undefined) samples.cueErrorMs.push(now + record.offset - visual.startedAt);
        record.lastCueAt = visual.startedAt; samples.cueTransitions++;
      }
    }
  }, 100);
  clockTimer = setInterval(() => { for (const record of clients) sendProbe(record); }, 10_000);
  monitorTimer = setInterval(async () => {
    try {
      const now = performance.now(), health = (await (await fetch(`${base}/health`)).json()).process;
      samples.memoryMiB.push(mib(health.rssBytes)); samples.eventLoopMaxMs.push(Number(health.eventLoopDelayMaxMs.toFixed(2)));
      const span = now - previousHealth.at, cpuMicros = (health.cpuUserMicros - previousHealth.user) + (health.cpuSystemMicros - previousHealth.system);
      samples.cpuPercentOneCore.push(Number((cpuMicros / Math.max(1, span * 1000) * 100).toFixed(2)));
      previousHealth = { at: now, user: health.cpuUserMicros, system: health.cpuSystemMicros };
      const elapsed = now - startedMono, minute = Math.floor(elapsed / 60_000);
      if (elapsed - lastMetricsAt >= 60_000) {
        lastMetricsAt = elapsed;
        process.stdout.write(JSON.stringify({ enduranceMinute: minute, targetMinutes: durationMs / 60_000, rssMiB: mib(health.rssBytes), cpuPercentOneCore: samples.cpuPercentOneCore.at(-1), eventLoopMaxMs: Number(health.eventLoopDelayMaxMs.toFixed(2)), clientsConnected: clients.filter(record => record.connected).length, acceptedStates: samples.acceptedStates, rejectedStates: samples.rejectedStates, clockSamples: samples.clockRttMs.length, cueTransitions: samples.cueTransitions, unexpectedRejections }) + '\n');
      }
      if (minute > 0 && minute % 10 === 0 && elapsed - (rooms[0].lastSafeCycleAt || 0) >= 9.5 * 60_000) {
        rooms[0].lastSafeCycleAt = elapsed; await safeBlackoutCycle(rooms[0]); await safeBlackoutCycle(rooms[1]);
      }
      if (minute > 0 && minute % 5 === 0 && elapsed - (rooms[0].lastReconnectAt || 0) >= 4.8 * 60_000) {
        rooms[0].lastReconnectAt = elapsed; await reconnectRecord(rooms[0].clients[0]); await reconnectRecord(rooms[1].clients[0]);
      }
      if (minute > 0 && elapsed - (rooms[0].lastMarqueeAt || 0) >= 30_000) {
        rooms[0].lastMarqueeAt = elapsed;
        for (const room of rooms) await command(room, 'marquee', { text: `Local endurance ${minute}m ${Math.floor(elapsed / 1000)}s` });
      }
    } catch (error) { process.stderr.write(`monitor/action failure: ${error.stack || error}\n`); }
  }, 5_000);
  await delay(durationMs);
  clearInterval(monitorTimer); monitorTimer = 0;
  const actualMs = performance.now() - startedMono;
  for (const room of rooms) { await command(room, 'blackout'); }
  const endHealth = (await (await fetch(`${base}/health`)).json()).process;
  const result = { status: actualMs >= 30 * 60_000 ? 'EXECUTED — PASS duration requirement met' : 'PARTIALLY EXECUTED', actualMinutes: Number((actualMs / 60_000).toFixed(2)), rooms: rooms.length, audienceClients: clients.length, connectedAtEnd: clients.filter(record => record.connected).length, samples: { rssMiB: { count: samples.memoryMiB.length, min: Math.min(...samples.memoryMiB), p50: percentile(samples.memoryMiB, .5), p95: percentile(samples.memoryMiB, .95), max: Math.max(...samples.memoryMiB) }, cpuPercentOneCore: { count: samples.cpuPercentOneCore.length, p50: percentile(samples.cpuPercentOneCore, .5), p95: percentile(samples.cpuPercentOneCore, .95), max: Math.max(...samples.cpuPercentOneCore) }, eventLoopMaxMs: { count: samples.eventLoopMaxMs.length, max: Math.max(...samples.eventLoopMaxMs) }, clockRttMs: { count: samples.clockRttMs.length, p50: percentile(samples.clockRttMs, .5), p95: percentile(samples.clockRttMs, .95), p99: percentile(samples.clockRttMs, .99), max: Number(Math.max(...samples.clockRttMs).toFixed(2)) }, clockOffsetMs: { count: samples.clockOffsetMs.length, p50: percentile(samples.clockOffsetMs, .5), p95: percentile(samples.clockOffsetMs, .95), p99: percentile(samples.clockOffsetMs, .99), maxAbs: Number(Math.max(...samples.clockOffsetMs.map(Math.abs)).toFixed(2)) }, cueErrorMs: { count: samples.cueErrorMs.length, p50: percentile(samples.cueErrorMs, .5), p95: percentile(samples.cueErrorMs, .95), p99: percentile(samples.cueErrorMs, .99), maxAbs: samples.cueErrorMs.length ? Number(Math.max(...samples.cueErrorMs.map(Math.abs)).toFixed(2)) : null } }, evaluatorTicks: samples.evaluatorTicks, plansObserved: samples.plansObserved, runningEvaluations: samples.runningEvaluations, syncProbes: samples.syncProbes, failedProbes: samples.failedProbes, cueTransitions: samples.cueTransitions, reconnects: samples.reconnects, blackoutCycles: samples.blackoutCycles, acceptedStates: samples.acceptedStates, rejectedStates: samples.rejectedStates, unexpectedRejections, processStartRssMiB: mib(baselineProcess.rssBytes), finalRssMiB: mib(endHealth.rssBytes), finalRooms: (await (await fetch(`${base}/health`)).json()).rooms, methodology: 'Local loopback only; two disposable rooms, 12 synthetic audience clients (6 per room), two authenticated controller sockets with 10-second heartbeats, shared serialized state gate, actual showStateAt evaluator at 100ms cadence, 10-second clock probes, active 24-cue/10-minute plans, one audience reconnect per room every 5 minutes, and blackouts followed by fresh sync admission every 10 minutes. No slow-reader injection, mobile hardware, TLS/proxy, or CPU/RAM quota simulation.' };
  console.log(JSON.stringify(result));
} finally {
  clearInterval(monitorTimer); clearInterval(evaluatorTimer); clearInterval(clockTimer); cueTimers.forEach(clearTimeout);
  for (const record of clients) { for (const pending of record.probes?.values?.() || []) clearTimeout(pending.timer); if (record.ws?.readyState < WebSocket.CLOSING) record.ws.terminate(); }
  for (const room of rooms) { clearInterval(room.heartbeat); if (room.operator?.readyState < WebSocket.CLOSING) room.operator.terminate(); }
  if (child.exitCode === null) { child.kill(); await once(child, 'exit'); }
  process.off('unhandledRejection', onUnhandled);
}
