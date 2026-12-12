import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import net from 'node:net';
import { once } from 'node:events';
import { WebSocket } from 'ws';

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function freePort() { const server = net.createServer(); server.listen(0, '127.0.0.1'); await once(server, 'listening'); const { port } = server.address(); await new Promise(resolve => server.close(resolve)); return port; }
async function ready(base, child) { const deadline = Date.now() + 10_000; while (Date.now() < deadline) { if (child.exitCode !== null) throw new Error(`server exited ${child.exitCode}`); try { if ((await fetch(`${base}/health`)).ok) return; } catch {} await wait(50); } throw new Error('server did not become ready'); }
function connect(base, role, room, credentials = {}) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { Origin: base } }); ws.inbox = [];
  ws.on('message', raw => ws.inbox.push(JSON.parse(raw.toString())));
  ws.once('open', () => ws.send(JSON.stringify({ type: 'hello', role, room, ...(role === 'operator' ? { token: credentials.token } : { reconnectToken: credentials.token || '' }) })));
  ws.next = async predicate => { const deadline = Date.now() + 5000; while (Date.now() < deadline) { const index = ws.inbox.findIndex(predicate); if (index >= 0) return ws.inbox.splice(index, 1)[0]; await wait(10); } throw new Error('protocol message timeout'); };
  return ws;
}
async function createRoom(base, authToken) { const response = await fetch(`${base}/api/rooms`, { method: 'POST', headers: { origin: base, authorization: `Bearer ${authToken}`, 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Restart resilience' }) }); assert.equal(response.status, 200); return response.json(); }

test('unexpected local process restart cannot resurrect prior room or operator authority', async t => {
  const port = await freePort(), base = `http://127.0.0.1:${port}`, authToken = randomBytes(32).toString('base64url'), roomId = '707070';
  const env = { ...process.env, HOST: '127.0.0.1', PORT: String(port), PUBLIC_BASE_URL: base, NODE_ENV: 'test', LIGHTSYNC_TEST_AUTH_TOKEN: authToken, LIGHTSYNC_TEST_ROOM_ID: roomId, LOG_LEVEL: 'error' };
  let child = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore' });
  const sockets = [];
  t.after(async () => { for (const socket of sockets) if (socket.readyState < WebSocket.CLOSING) socket.terminate(); if (child?.exitCode === null) { child.kill(); await once(child, 'exit'); } });
  await ready(base, child);
  const first = await createRoom(base, authToken); assert.equal(first.room.id, roomId);
  const guest = connect(base, 'audience', roomId); sockets.push(guest); await once(guest, 'open'); await guest.next(message => message.type === 'welcome');
  const command = async (action, commandId) => { const response = await fetch(`${base}/api/operator/command`, { method: 'POST', headers: { authorization: `Bearer ${first.token}`, 'content-type': 'application/json' }, body: JSON.stringify({ command: action, commandId }) }); assert.equal(response.status, 200, await response.text()); };
  await command('sync-start', 1);
  const current = await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${first.token}` } })).json();
  const joinedWait = guest.next(message => message.type === 'joined'); guest.send(JSON.stringify({ type: 'confirm-sync', testId: current.state.syncTest.testId }));
  const joined = await joinedWait; await command('start', 2);
  assert.equal((await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${first.token}` } })).json()).state.status, 'running');

  child.kill('SIGKILL'); await once(child, 'exit');
  child = spawn(process.execPath, ['src/server.js'], { env, stdio: 'ignore' }); await ready(base, child);
  assert.equal((await fetch(`${base}/api/rooms/${roomId}`)).status, 404, 'runtime rooms are not restored after process restart');
  const recreated = await createRoom(base, authToken);
  assert.equal(recreated.room.id, roomId); assert.notEqual(recreated.room.instance, first.room.instance);
  assert.equal(recreated.room.status, 'idle');

  const oldAudience = connect(base, 'audience', roomId, { token: joined.reconnectToken }); sockets.push(oldAudience); await once(oldAudience, 'open');
  const staleAdmission = await oldAudience.next(message => message.type === 'welcome');
  assert.equal(staleAdmission.state.instance, recreated.room.instance);
  assert.equal(staleAdmission.audienceIndex, null, 'prior-process reconnect token cannot restore confirmed audience authority');
  const staleAudienceClosed = once(oldAudience, 'close'); oldAudience.close(); await staleAudienceClosed;
  const oldOperator = connect(base, 'operator', roomId, { token: first.token }); sockets.push(oldOperator); await once(oldOperator, 'open');
  const [closeCode] = await once(oldOperator, 'close');
  assert.equal(closeCode, 1008, 'prior-process operator token is bound to the expired instance');
  assert.equal((await (await fetch(`${base}/api/operator/state`, { headers: { authorization: `Bearer ${recreated.token}` } })).json()).state.status, 'idle');

});
