/** Bounded exponential reconnect delay with full-cycle jitter around the cap. */
export function reconnectDelay(attempt, random = Math.random) {
  const exponent = Math.max(0, Math.min(4, Math.trunc(attempt) || 0));
  const base = Math.min(15_000, 1_000 * (2 ** exponent));
  const jitter = 0.8 + Math.min(1, Math.max(0, random())) * 0.4;
  return Math.floor(base * jitter);
}
