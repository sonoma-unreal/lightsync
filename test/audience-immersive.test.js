import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';

function makeNode(textContent = '') {
  const classes = new Set();
  return {
    textContent,
    hidden: false,
    classList: {
      add: name => classes.add(name),
      remove: name => classes.delete(name),
      contains: name => classes.has(name),
      toggle(name, force) {
        const enabled = force === undefined ? !classes.has(name) : Boolean(force);
        if (enabled) classes.add(name); else classes.delete(name);
        return enabled;
      },
    },
    attributes: new Map(),
    setAttribute(name, value) { this.attributes.set(name, value); },
    addEventListener(type, handler) { this[`on${type}`] = handler; },
    contains() { return false; },
  };
}

test('show-state mutations do not restart immersive control auto-hide', async () => {
  const gate = makeNode(), enter = makeNode(), support = makeNode(), toggle = makeNode();
  const showState = makeNode('Show is live');
  const nodes = new Map([
    ['#immersive-gate', gate], ['#immersive-enter', enter], ['#immersive-support-note', support],
    ['#immersive-toggle', toggle], ['#audience-theme-dark', makeNode()],
    ['#audience-theme-light', makeNode()], ['#show-state', showState],
  ]);
  const documentListeners = new Map(), timers = new Map();
  let nextTimer = 0, mutationCallback = null;
  const body = makeNode(); body.dataset = {};
  const document = {
    body,
    documentElement: {},
    querySelector: selector => nodes.get(selector) || null,
    addEventListener: (type, handler) => documentListeners.set(type, handler),
  };
  const window = {
    crowdImmersionActive: false,
    crowdEffectsVisible: true,
    addEventListener() {},
    dispatchEvent() {},
  };
  class MutationObserver {
    constructor(callback) { mutationCallback = callback; }
    observe() {}
  }
  runInNewContext(await readFile(new URL('../public/audience-immersive.js', import.meta.url), 'utf8'), {
    document, window, navigator: {}, matchMedia: () => ({ matches: false }),
    localStorage: { getItem: () => null, setItem() {} }, MutationObserver,
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
    setTimeout(callback, delay) { const id = ++nextTimer; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); },
  });

  enter.onclick();
  assert.equal(window.crowdImmersionActive, true);
  assert.equal(body.classList.contains('audience-ui-visible'), true);
  assert.equal(timers.size, 1);
  const timerId = timers.keys().next().value;

  showState.textContent = 'Show paused';
  mutationCallback();

  assert.deepEqual([...timers.keys()], [timerId], 'state update must preserve the original hide deadline');
  timers.get(timerId).callback();
  assert.equal(body.classList.contains('audience-ui-visible'), false);
  assert.equal(window.crowdEffectsVisible, true);
  assert.equal(window.crowdImmersionActive, true);
});
