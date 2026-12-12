/** Accept authoritative audience snapshots only when their lifecycle version advances. */
export function createAudienceStateGate(expectedRoomId, expectedInstance, minimumVersion = null) {
  let accepted = null;
  const validMinimum = minimumVersion === null || (minimumVersion && Number.isSafeInteger(minimumVersion.epoch) && minimumVersion.epoch >= 0
    && Number.isSafeInteger(minimumVersion.sequence) && minimumVersion.sequence >= 0);
  const floor = validMinimum && minimumVersion ? { epoch: minimumVersion.epoch, sequence: minimumVersion.sequence } : null;
  function inspect(next) {
    if (!validMinimum || !next || typeof next !== 'object' || Array.isArray(next)
      || typeof next.id !== 'string' || next.id !== expectedRoomId
      || typeof next.instance !== 'string' || next.instance.length < 1
      || typeof expectedInstance !== 'string' || next.instance !== expectedInstance
      || !Number.isSafeInteger(next.epoch) || next.epoch < 0
      || !Number.isSafeInteger(next.sequence) || next.sequence < 0) return 'rejected';
    if (!accepted && floor && (next.epoch < floor.epoch || next.sequence <= floor.sequence)) return 'rejected';
    if (accepted) {
      if (next.id !== accepted.id || next.instance !== accepted.instance) return 'rejected';
      if (next.epoch < accepted.epoch || next.sequence < accepted.sequence) return 'rejected';
      if (next.epoch === accepted.epoch && next.sequence === accepted.sequence) {
        return JSON.stringify(next) === JSON.stringify(accepted) ? 'duplicate' : 'rejected';
      }
    }
    accepted = next;
    return 'accepted';
  }
  return {
    accept(next) {
      return inspect(next) === 'accepted';
    },
    inspect,
    get current() { return accepted; },
  };
}

/** Route state-bearing server envelopes through the same gate used by the audience client. */
export function dispatchAudienceStateMessage(message, gate, beforeRender, render) {
  if (!message || typeof message !== 'object' || !message.state || typeof render !== 'function') return false;
  const result = gate?.inspect?.(message.state);
  if (result !== 'accepted') return false;
  beforeRender?.(message);
  render(message.state, message);
  return true;
}
