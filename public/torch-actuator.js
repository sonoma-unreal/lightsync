/** Serialize camera-track torch changes and reconcile to the latest request. */
export function createTorchActuator(onFailure = () => {}) {
  let track = null;
  let desired = false;
  let enabled = false;
  let applying = false;
  let pending = Promise.resolve();

  async function reconcile() {
    while (track && track.readyState !== 'ended' && desired !== enabled) {
      const activeTrack = track;
      const target = desired;
      try {
        await activeTrack.applyConstraints({ advanced: [{ torch: target }] });
      } catch (error) {
        try { activeTrack.stop(); } catch { /* Stopping the track is the final off safeguard. */ }
        if (track === activeTrack) track = null;
        desired = false;
        enabled = false;
        try { await onFailure(error); } catch { /* Output fallback must not create an unhandled rejection. */ }
        return;
      }

      if (track !== activeTrack) {
        if (target) {
          try { await activeTrack.applyConstraints({ advanced: [{ torch: false }] }); } catch { /* The track is detached and stopped by its owner. */ }
        }
        enabled = false;
        continue;
      }
      enabled = target;
    }
  }

  function set(wanted) {
    desired = Boolean(wanted);
    if (!track || track.readyState === 'ended' || applying || desired === enabled) return pending;
    applying = true;
    pending = Promise.resolve()
      .then(reconcile)
      .finally(() => {
        applying = false;
        if (track && track.readyState !== 'ended' && desired !== enabled) void set(desired);
      });
    return pending;
  }

  function attach(nextTrack) {
    track = nextTrack || null;
    desired = false;
    enabled = false;
  }

  function detach() {
    const detached = track;
    track = null;
    desired = false;
    enabled = false;
    if (detached && detached.readyState !== 'ended') {
      try { void Promise.resolve(detached.applyConstraints({ advanced: [{ torch: false }] })).catch(() => {}); } catch { /* Its owner also stops the media track. */ }
    }
    return detached;
  }

  return {
    attach,
    set,
    detach,
    get enabled() { return enabled; },
    get desired() { return desired; },
  };
}
