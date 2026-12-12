import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import net from 'node:net';
import { once } from 'node:events';
import { performance } from 'node:perf_hooks';
import { WebSocket } from 'ws';

const counts = (process.env.RECONNECT_CLIENTS || '100,250,500').split(',').map(Number);
if (!counts.length || counts.some(value => !Number.isSafeInteger(value) || value < 1 || value > 500)) throw new Error('RECONNECT_CLIENTS must contain values from 1 to 500');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() { const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening'); const { port } = server.address(); await new Promise(resolve => server.close(resolve)); return port; }
async function ready(base, child) { const end = Date.now() + 10_000; while (Date.now() < end) { if (child.exitCode !== null) throw new Error(`server exited ${child.exitCode}`); try { if ((await fetch(`${base}/health`)).ok) return; } catch {} await delay(50); } throw new Error('server did not start'); }
function client(base, room, reconnectToken = '') {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { Origin: base } });
  ws.waiters = []; ws.inbox = [];
  ws.on('message', raw => { let msg; try { msg = JSON.parse(raw.toString()); } catch { return; } const waiter = ws.waiters.find(item => item.match(msg)); if (waiter) { ws.waiters.splice(ws.waiters.indexOf(waiter), 1); clearTimeout(waiter.timer); waiter.resolve(msg); } else ws.inbox.push(msg); });
  ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', role: 'audience', room, reconnectToken })));
  ws.next = (match, timeout = 8000) => { const index = ws.inbox.findIndex(match); if (index >= 0) return Promise.resolve(ws.inbox.splice(index, 1)[0]); return new Promise((resolve, reject) => { const waiter = { match, resolve, timer: setTimeout(() => { ws.waiters.splice(ws.waiters.indexOf(waiter), 1); reject(new Error('audience protocol timeout')); }, timeout) }; ws.waiters.push(waiter); }); };
  return ws;
}
async function run(count) {
  const port = await freePort(), base = `http://127.0.0.1:${port}`, authToken = randomBytes(32).toString('base64url');
  const child = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_BASE_URL: base, NODE_ENV: 'test', LIGHTSYNC_TEST_AUTH_TOKEN: authToken, MAX_AUDIENCE_PER_ROOM: '1000', LOG_LEVEL: 'error' }, stdio: 'ignore' });
  const sockets = [];
  try {
    await ready(base, child);
    const roomResponse = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { origin: base, authorization: `Bearer ${authToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: `Reconnect ${count}` }) });
    if (!roomResponse.ok) throw new Error(`room creation ${roomResponse.status}`);
    const { room, token } = await roomResponse.json();
    const stable = client(base, room.id); sockets.push(stable); await once(stable, 'open'); await stable.next(message => message.type === 'welcome');
    const initial = [];
    for (let start = 0; start < count; start += 50) {
      const batch = Array.from({ length: Math.min(50, count - start) }, () => { const ws = client(base, room.id); sockets.push(ws); return ws; });
      await Promise.all(batch.map(async ws => { await once(ws, 'open'); const welcome = await ws.next(message => message.type === 'welcome'); return { ws, welcome }; }));
      initial.push(...batch);
    }
    let commandId = 0;
    const command = async command => { const response = await fetch(`${base}/api/operator/command`, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ command, commandId: ++commandId }) }); if (!response.ok) throw new Error(`command ${command} returned ${response.status}: ${await response.text()}`); return response.json(); };
    await command('sync-start');
    const testState = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${token}` } })).json();
    const testId = testState.state.syncTest.testId;
    const participants = [stable, ...initial];
    const joins = participants.map(ws => ws.next(message => message.type === 'joined', 12_000));
    for (const ws of participants) ws.send(JSON.stringify({ type: 'confirm-sync', testId }));
    const joinResults = await Promise.all(joins);
    const tokens = joinResults.slice(1).map(result => result.reconnectToken);
    if (tokens.some(value => typeof value !== 'string')) throw new Error('audience admission did not issue all reconnect tokens');
    await command('start');
    const started = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${token}` } })).json();
    if (started.state.status !== 'running') throw new Error('show did not reach running state');
    await Promise.all(initial.map(ws => new Promise(resolve => { ws.once('close', resolve); ws.terminate(); })));
    const memoryBefore = (await (await fetch(`${base}/health`)).json()).process;
    const recoveries = [], recoveryStart = performance.now();
    for (let start = 0; start < count; start += 50) {
      const batch = tokens.slice(start, start + 50).map(reconnectToken => { const ws = client(base, room.id, reconnectToken); sockets.push(ws); return ws; });
      await Promise.all(batch.map(async ws => {
        const openedAt = performance.now(); await once(ws, 'open');
        const welcome = await ws.next(message => message.type === 'welcome', 10_000);
        const snapshotMs = performance.now() - openedAt;
        const probeId = randomUUID(), clientSent = performance.now();
        const reply = ws.next(message => message.type === 'sync' && message.probeId === probeId, 3000);
        ws.send(JSON.stringify({ type: 'sync', probeId, clientSent })); await reply;
        recoveries.push({ snapshotMs, active: welcome.state.status === 'running', confirmed: typeof welcome.audienceIndex === 'number', audience: welcome.state.audience });
      }));
    }
    const reconnectMs = performance.now() - recoveryStart;
    const recoveredState = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${token}` } })).json();
    if (recoveries.length !== count || recoveries.some(result => !result.active || !result.confirmed)) throw new Error(`recovered only ${recoveries.filter(result => result.active && result.confirmed).length}/${count} with active confirmed state`);
    const blackoutWait = stable.next(message => message.type === 'blackout', 5000);
    await command('blackout'); await blackoutWait;
    for (const ws of sockets.slice(1)) await new Promise(resolve => { if (ws.readyState >= WebSocket.CLOSING) return resolve(); ws.once('close', resolve); ws.close(); });
    const safeSocket = client(base, room.id, tokens[0]); sockets.push(safeSocket); await once(safeSocket, 'open');
    const safeWelcome = await safeSocket.next(message => message.type === 'welcome');
    const health = (await (await fetch(`${base}/health`)).json()).process;
    console.log(JSON.stringify({ clients: count, initialAdmitted: tokens.length, recovered: recoveries.length, reconnectMs: Number(reconnectMs.toFixed(1)), snapshotMs: { p50: percentile(recoveries.map(value => value.snapshotMs), .5), p95: percentile(recoveries.map(value => value.snapshotMs), .95), p99: percentile(recoveries.map(value => value.snapshotMs), .99), max: Number(Math.max(...recoveries.map(value => value.snapshotMs)).toFixed(2)) }, recoveredWithActiveState: recoveries.filter(value => value.active).length, confirmedReconnects: recoveries.filter(value => value.confirmed).length, finalAudienceCount: recoveredState.state.audience, blackoutReconnect: { status: safeWelcome.state.status, confirmed: typeof safeWelcome.audienceIndex === 'number' }, process: { beforeRssMiB: mib(memoryBefore.rssBytes), afterRssMiB: mib(health.rssBytes), eventLoopMaxMs: Number(health.eventLoopDelayMaxMs.toFixed(2)) } }));
    safeSocket.close(); stable.close();
  } finally {
    for (const ws of sockets) if (ws.readyState < WebSocket.CLOSING) ws.terminate();
    if (child.exitCode === null) { child.kill(); await once(child, 'exit'); }
  }
}
function mib(bytes) { return Number((bytes / 1024 / 1024).toFixed(2)); }
function percentile(values, p) { const sorted = [...values].sort((a, b) => a - b); return Number(sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)].toFixed(2)); }
for (const count of counts) await run(count);
