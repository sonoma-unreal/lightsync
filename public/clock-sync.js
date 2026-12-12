const PROBE_ID = /^[\da-f]{8}-[\da-f]{4}-[1-8][\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i;

export function createClockProbeId(cryptoApi = globalThis.crypto) {
  if (typeof cryptoApi?.randomUUID === 'function') return cryptoApi.randomUUID();
  if (typeof cryptoApi?.getRandomValues !== 'function') throw new Error('Secure random numbers are unavailable');
  const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function calculateClockSample({ clientSent, serverReceived, serverSent, receivedAt }, maxRttMs = 2000) {
  const values = [clientSent, serverReceived, serverSent, receivedAt];
  if (!values.every(Number.isFinite) || values.some(value => value < 0 || value > Number.MAX_SAFE_INTEGER)
    || receivedAt < clientSent || serverSent < serverReceived) return null;
  const rtt = (receivedAt - clientSent) - (serverSent - serverReceived);
  const offset = ((serverReceived - clientSent) + (serverSent - receivedAt)) / 2;
  if (!Number.isFinite(rtt) || rtt < 0 || rtt > maxRttMs || !Number.isFinite(offset)) return null;
  return { rtt, offset };
}

/** Tracks room-clock probes across one audience WebSocket generation. */
export function createClockProbeTracker({ ttlMs = 5000, maxPending = 32, maxRttMs = 2000 } = {}) {
  let connectionId = 0;
  let serial = 0;
  const pending = new Map();
  const latestAccepted = new Map();
  const counters = { issued: 0, accepted: 0, stale: 0, duplicate: 0, unknown: 0, invalid: 0, expired: 0, capacity: 0, oldConnection: 0 };

  function expire(now) {
    for (const [probeId, record] of pending) if (record.expiresAt <= now) {
      pending.delete(probeId); counters.expired++;
    }
  }

  return {
    beginConnection() {
      connectionId++; serial = 0; pending.clear(); latestAccepted.clear();
      return connectionId;
    },
    endConnection(id) {
      if (id !== connectionId) return false;
      connectionId++; pending.clear(); latestAccepted.clear(); serial = 0;
      return true;
    },
    issue({ probeId, clientSent, scope = 'room', owner = null, now = clientSent, connection = connectionId }) {
      expire(now);
      if (connection !== connectionId || !PROBE_ID.test(probeId || '') || !Number.isFinite(clientSent)
        || clientSent < 0 || clientSent > Number.MAX_SAFE_INTEGER || typeof scope !== 'string' || !scope) return false;
      if (pending.has(probeId)) { counters.duplicate++; return false; }
      if (pending.size >= maxPending) { counters.capacity++; return false; }
      pending.set(probeId, { probeId, clientSent, scope, owner, connection, serial: ++serial, expiresAt: now + ttlMs });
      counters.issued++;
      return true;
    },
    accept(message, { connection = connectionId, receivedAt } = {}) {
      expire(receivedAt);
      if (connection !== connectionId) { counters.oldConnection++; return { ok: false, reason: 'old-connection' }; }
      if (!message || typeof message !== 'object' || !PROBE_ID.test(message.probeId || '')) { counters.invalid++; return { ok: false, reason: 'invalid-id' }; }
      const record = pending.get(message.probeId);
      if (!record) { counters.unknown++; return { ok: false, reason: 'unknown-or-duplicate' }; }
      if (record.connection !== connection) { counters.oldConnection++; return { ok: false, reason: 'old-connection' }; }
      if (message.clientSent !== record.clientSent) { counters.invalid++; return { ok: false, reason: 'timestamp-mismatch' }; }
      const sample = calculateClockSample({ clientSent: record.clientSent, serverReceived: message.serverReceived, serverSent: message.serverSent, receivedAt }, maxRttMs);
      if (!sample) { counters.invalid++; return { ok: false, reason: 'invalid-timing' }; }
      pending.delete(message.probeId);
      const newest = latestAccepted.get(record.scope) || 0;
      if (record.serial < newest) { counters.stale++; return { ok: false, reason: 'stale' }; }
      latestAccepted.set(record.scope, record.serial);
      counters.accepted++;
      return { ok: true, ...sample, probeId: record.probeId, clientSent: record.clientSent, scope: record.scope, owner: record.owner, serial: record.serial };
    },
    cancelOwner(owner) {
      for (const [probeId, record] of pending) if (record.owner === owner) pending.delete(probeId);
    },
    cancelProbe(probeId) { return pending.delete(probeId); },
    has(probeId) { return pending.has(probeId); },
    expire,
    get connection() { return connectionId; },
    get pendingCount() { return pending.size; },
    get stats() { return { ...counters, pending: pending.size }; },
  };
}

export function medianClockEstimate(samples) {
  const values = samples.filter(sample => Number.isFinite(sample?.rtt) && sample.rtt >= 0 && Number.isFinite(sample?.offset));
  if (!values.length) return null;
  const median = entries => {
    const sorted = [...entries].sort((a, b) => a - b), middle = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  };
  return { rtt: median(values.map(sample => sample.rtt)), offset: median(values.map(sample => sample.offset)), samples: values.length };
}
