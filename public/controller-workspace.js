const STORAGE_KEY = 'crowdsync.controller.workspace.v2';
const LAYOUT_PRESETS_KEY = 'crowdsync.controller.workspace-presets.v1';
const THEME_KEY = 'crowdsync.controller.theme.v1';
const PERFORMANCE_KEY = 'crowdsync.controller.performance.v1';
const WORKSPACE_MODE_KEY = 'crowdsync.controller.workspace-mode.v1';
const ICONS = {
  minimize: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 11.5h10"/></svg>',
  restore: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4h8v8H4z"/></svg>',
  close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg>',
};
const roots = [...document.querySelectorAll('[data-workspace-grid]')];
const prefsButton = document.querySelector('#controller-preferences');
const preferenceDialog = document.createElement('dialog');
preferenceDialog.className = 'controller-preferences-dialog';
preferenceDialog.setAttribute('aria-labelledby', 'controller-preferences-title');
  preferenceDialog.innerHTML = '<form method="dialog"><header><div><div class="eyebrow">PRODUCTION DESK</div><h2 id="controller-preferences-title">Control desk settings</h2></div><button class="square-icon" value="close" aria-label="Close preferences"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button></header><p class="preferences-copy">Tune your production workspace. Layout and appearance stay saved on this device.</p><section class="preference-section workspace-layout-section"><h3>Saved workspace layouts</h3><p class="small-copy">Save window positions, sizes, visibility and arrangement for reuse on another show.</p><div class="workspace-layout-save-row"><input id="workspace-layout-name" maxlength="40" placeholder="Name this layout" aria-label="Workspace layout name"><button id="save-workspace-layout" class="button button-secondary" type="button">Save current</button></div><div class="workspace-layout-load-row"><select id="workspace-layout-select" aria-label="Saved workspace layouts"><option value="">No saved layouts</option></select><button id="load-workspace-layout" class="button button-secondary" type="button" disabled>Load</button><button id="delete-workspace-layout" class="button button-quiet" type="button" disabled>Delete</button></div><p id="workspace-layout-status" class="small-copy" aria-live="polite"></p></section><section class="preference-section theme-section"><h3>Theme</h3><p class="small-copy">Pick a palette or save your own colors for this browser.</p><div class="preference-choice-row"><button type="button" data-theme-choice="dark">Dark</button><button type="button" data-theme-choice="light">Light</button><button type="button" data-theme-choice="aurora">Aurora</button><button type="button" data-theme-choice="ember">Ember</button></div><div class="theme-save-row"><input id="custom-theme-name" maxlength="32" placeholder="Name a theme" aria-label="Custom theme name"><select id="saved-theme-select" aria-label="Saved custom themes"><option value="">Saved themes</option></select><button id="load-custom-theme" class="button button-secondary" type="button" disabled>Use</button><button id="delete-custom-theme" class="button button-quiet" type="button" disabled>Delete</button></div><div class="theme-color-fields"><label>Background<input data-theme-color="bg" type="color" value="#090909"></label><label>Panel<input data-theme-color="panel" type="color" value="#111110"></label><label>Raised<input data-theme-color="raised" type="color" value="#191917"></label><label>Lines<input data-theme-color="line" type="color" value="#363632"></label><label>Text<input data-theme-color="text" type="color" value="#f2f1ec"></label><label>Accent<input data-theme-color="action" type="color" value="#b8a8ff"></label></div><button id="save-custom-theme" class="button button-secondary" type="button">Save custom theme</button><p id="theme-status" class="small-copy" aria-live="polite"></p></section><section class="preference-section"><h3>Workspace layout</h3><p class="small-copy">Choose a step-by-step flow or keep every control on one scrollable desk.</p><div class="preference-choice-row"><button type="button" data-workspace-mode="tabs">Tabbed workflow</button><button type="button" data-workspace-mode="all">Full desk</button></div></section><section class="preference-section"><label class="preference-switch"><span><strong>Performance mode</strong><small>Reduce background movement and interface transitions.</small></span><input id="performance-mode" type="checkbox"><i aria-hidden="true"></i></label></section><section class="preference-section"><h3>Workspace windows</h3><div class="workspace-window-list"></div><button class="button button-secondary restore-all" type="button">Restore all windows</button><button class="button button-quiet reset-layout" type="button">Reset layout and preferences</button></section></form>';
document.body.append(preferenceDialog);
const contextMenu = document.createElement('div');
contextMenu.className = 'workspace-context-menu hidden';
contextMenu.setAttribute('role', 'menu');
contextMenu.innerHTML = '<button type="button" role="menuitem" data-action="hide">Hide this window</button><button type="button" role="menuitem" data-action="restore">Restore all windows</button>';
document.body.append(contextMenu);
const addWindowButton = document.createElement('button');
addWindowButton.className = 'workspace-add-button';
addWindowButton.type = 'button';
addWindowButton.setAttribute('aria-label', 'Open a workspace panel');
addWindowButton.title = 'Open panel';
addWindowButton.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
const addWindowDialog = document.createElement('dialog');
addWindowDialog.className = 'add-window-dialog';
addWindowDialog.setAttribute('aria-labelledby', 'add-window-title');
addWindowDialog.innerHTML = '<header><div><div class="eyebrow">WORKSPACE</div><h2 id="add-window-title">Open a panel</h2></div><button class="square-icon" value="close" formmethod="dialog" aria-label="Close panel picker"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 6-12 12M6 6l12 12"/></svg></button></header><p>Choose a panel to reveal it and jump to its workspace. Drag a title bar to reorder panels, or hold Shift while dragging to place one freely. Resize from an edge or corner. Right-click a panel to hide it.</p><div class="add-window-options"><button type="button" data-add-window="sync-check"><strong>Sync check</strong><small>Manage the audience timing test.</small></button><button type="button" data-add-window="join-code"><strong>Room code &amp; QR</strong><small>Share the room with guests.</small></button><button type="button" data-add-window="effect-library"><strong>Effects library</strong><small>Choose and preview built-in looks.</small></button><button type="button" data-add-window="custom-effects"><strong>Custom effects</strong><small>Compose and save timed light sequences.</small></button><button type="button" data-add-window="color-palette"><strong>Color palette</strong><small>Choose colors for live lighting and cue designs.</small></button><button type="button" data-add-window="cue-sheet"><strong>Songs &amp; beat cues</strong><small>Upload audio, analyze rhythm, and create a light score.</small></button><button type="button" data-add-window="keyframe-timeline"><strong>Keyframe timeline</strong><small>Arrange light changes along detected beats.</small></button><button type="button" data-add-window="crowd-preview"><strong>Audience preview</strong><small>Preview the selected show output.</small></button><button type="button" data-add-window="show-controls"><strong>Live controls</strong><small>Transport, output and audience messaging.</small></button><button type="button" data-add-window="show-activity"><strong>Show activity</strong><small>Recent room events and connection status.</small></button></div>';
document.body.append(addWindowDialog);
const consoleView = document.querySelector('#console');
const consoleActions = consoleView?.querySelector('.console-heading-actions');
(consoleActions || document.body).append(addWindowButton);
function updateAddButtonVisibility() { addWindowButton.classList.toggle('hidden', !!consoleView?.classList.contains('hidden')); }
updateAddButtonVisibility();
if (consoleView) new MutationObserver(updateAddButtonVisibility).observe(consoleView, { attributes: true, attributeFilter: ['class'] });

let draggedWindow = null;
let activeMenuWindow = null;
let pointerOrigin = null;
let movingWindow = null;
let dragSlot = null;
let snapTarget = null;
let resizeState = null;
const defaultOrders = new Map();
const defaultHidden = new Map();
let workspaceState = readWorkspace();

function readWorkspace() {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}
function readWorkspacePresets() {
  try {
    const value = JSON.parse(localStorage.getItem(LAYOUT_PRESETS_KEY) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim() && item.name.length <= 40 && item.state && typeof item.state === 'object').slice(0, 20);
  } catch { return []; }
}
let workspacePresets = readWorkspacePresets();
function saveWorkspace() {
  workspaceState = Object.fromEntries(roots.map((root) => [root.dataset.workspaceGrid, {
    order: [...root.querySelectorAll(':scope > .workspace-window')].map((node) => node.dataset.windowId),
    hidden: [...root.querySelectorAll(':scope > .workspace-window.is-hidden-window')].map((node) => node.dataset.windowId),
    minimized: [...root.querySelectorAll(':scope > .workspace-window.is-minimized-window')].map((node) => node.dataset.windowId),
    free: Object.fromEntries([...root.querySelectorAll(':scope > .workspace-window.is-free-window')].map((node) => [node.dataset.windowId, {
      x: Number(node.dataset.freeX) || 0, y: Number(node.dataset.freeY) || 0, width: Number(node.dataset.freeWidth) || node.getBoundingClientRect().width,
    }])),
    sizes: Object.fromEntries([...root.querySelectorAll(':scope > .workspace-window[data-window-columns], :scope > .workspace-window[data-window-width], :scope > .workspace-window[data-window-height]')].map((node) => [node.dataset.windowId, {
      columns: Number(node.dataset.windowColumns) || null, width: Number(node.dataset.windowWidth) || null, height: Number(node.dataset.windowHeight) || null,
    }])),
  }]));
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(workspaceState)); } catch {}
  renderWindowSettings();
}
function applyWorkspaceSnapshot(snapshot) {
  for (const root of roots) {
    const saved = snapshot?.[root.dataset.workspaceGrid] || {};
    const cards = [...root.querySelectorAll(':scope > .workspace-window')];
    const byId = new Map(cards.map((card) => [card.dataset.windowId, card]));
    const ordered = [], seen = new Set();
    for (const id of Array.isArray(saved.order) ? saved.order : []) if (byId.has(id) && !seen.has(id)) { ordered.push(byId.get(id)); seen.add(id); }
    for (const card of cards) if (!seen.has(card.dataset.windowId)) ordered.push(card);
    ordered.forEach((card) => root.append(card));
    for (const card of cards) {
      card.classList.remove('is-hidden-window', 'is-minimized-window', 'is-resized-window');
      updateMinimizeControl(card, false);
      card.removeAttribute('data-window-columns'); card.removeAttribute('data-window-width'); card.removeAttribute('data-window-height');
      card.style.removeProperty('--window-columns'); card.style.removeProperty('--window-width'); card.style.removeProperty('--window-height');
      clearFreePosition(card);
    }
    for (const id of saved.hidden || []) byId.get(id)?.classList.add('is-hidden-window');
    for (const id of saved.minimized || []) { const card = byId.get(id); if (card) { card.classList.add('is-minimized-window'); updateMinimizeControl(card, true); } }
    for (const [id, size] of Object.entries(saved.sizes || {})) {
      const card = byId.get(id); if (!card) continue;
      if (Number.isInteger(size.columns) && size.columns >= 2 && size.columns <= 12) setWindowColumns(card, size.columns);
      if (Number.isInteger(size.width) && size.width >= 280 && size.width <= 2400) setWindowWidth(card, size.width);
      if (Number.isInteger(size.height) && size.height >= 192 && size.height <= 1024) setWindowHeight(card, size.height);
    }
    for (const [id, position] of Object.entries(saved.free || {})) {
      const card = byId.get(id); if (!card || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) continue;
      setFreePosition(card, Math.max(0, position.x), Math.max(0, position.y), Math.max(280, Number(position.width) || card.getBoundingClientRect().width));
    }
  }
  contextMenu.classList.add('hidden'); saveWorkspace();
}
function labelFor(card) {
  const labels = [
    ['audience-setup-card', 'AUDIENCE SYNC'], ['join-card', 'JOIN CODE'],
    ['crowd-preview-card', 'CROWD MONITOR'], ['effects-card', 'LIGHT DESIGN'], ['custom-effect-maker-card', 'CUSTOM EFFECTS'], ['color-palette-card', 'COLOR PALETTE'],
    ['cue-builder-card', 'BEAT SEQUENCER'], ['keyframe-timeline-card', 'KEYFRAME TIMELINE'],
    ['live-controls-card', 'LIVE CONSOLE'], ['activity-card', 'ROOM ACTIVITY'],
  ];
  return labels.find(([className]) => card.classList.contains(className))?.[1]
    || card.querySelector('h2,h3')?.textContent?.trim() || 'Workspace window';
}
function addWindowBar(card) {
  // Rebuild chrome on cards that have not been initialized by this version.
  // This repairs markup left behind by older workspace bootstraps and keeps
  // their stale titlebar handlers from stacking with the current controls.
  card.querySelectorAll(':scope > .workspace-windowbar, :scope > .workspace-resize-handle, :scope > .workspace-size-readout').forEach((element) => element.remove());
  const label = labelFor(card);
  const bar = document.createElement('div');
  bar.className = 'workspace-windowbar';
  bar.title = 'Drag to snap · hold Shift to place freely over other windows';
  bar.innerHTML = `<span class="workspace-window-title"></span><div class="workspace-window-controls"><button class="workspace-minimize" type="button" aria-label="Minimize ${label}" aria-expanded="true" title="Minimize">${ICONS.minimize}</button><button class="workspace-hide" type="button" aria-label="Close ${label}" title="Close window">${ICONS.close}</button></div>`;
  bar.querySelector('.workspace-window-title').textContent = label;
  const cardPadding = getComputedStyle(card);
  bar.style.setProperty('--workspace-bar-overhang-top', cardPadding.paddingTop);
  bar.style.setProperty('--workspace-bar-overhang-left', cardPadding.paddingLeft);
  bar.style.setProperty('--workspace-bar-overhang-right', cardPadding.paddingRight);
  bar.addEventListener('pointerdown', startDrag, { passive: false });
  bar.addEventListener('dragstart', (event) => event.preventDefault());
  bar.querySelector('.workspace-minimize').addEventListener('click', () => toggleMinimize(card));
  bar.querySelector('.workspace-hide').addEventListener('click', () => hideWindow(card));
  card.prepend(bar);
  for (const [edge, description] of [['n','top edge'],['ne','top-right corner'],['e','right edge'],['se','bottom-right corner'],['s','bottom edge'],['sw','bottom-left corner'],['w','left edge'],['nw','top-left corner']]) {
    const resizeHandle = document.createElement('button');
    resizeHandle.className = 'workspace-resize-handle'; resizeHandle.type = 'button'; resizeHandle.dataset.resizeEdge = edge;
    resizeHandle.setAttribute('aria-label', `Resize ${label} from the ${description}`); resizeHandle.title = `Resize from ${description}`;
    if (edge === 'se') resizeHandle.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 15 15 5M9 15l6-6M13 15l2-2"/></svg>';
    resizeHandle.addEventListener('pointerdown', startResize, { passive: false });
    resizeHandle.addEventListener('keydown', resizeByKeyboard);
    card.append(resizeHandle);
  }
  const sizeReadout = document.createElement('output');
  sizeReadout.className = 'workspace-size-readout'; sizeReadout.setAttribute('aria-live', 'polite'); sizeReadout.setAttribute('aria-hidden', 'true');
  card.append(sizeReadout);
  card.classList.add('workspace-window');
  card.dataset.windowLabel = label;
}
function setupRoots() {
  for (const root of roots) {
    const children = root.dataset.workspaceGrid === 'show'
      ? [...root.querySelectorAll('.show-editor-grid > .card'), ...root.querySelectorAll(':scope > .card')]
      : [...root.querySelectorAll(':scope > .card')];
    for (const card of children) {
      // A stale or repeated workspace bootstrap can leave duplicate chrome on
      // an existing card. Normalize it before the ready guard so reloads repair
      // old DOM instead of preserving stacked title bars indefinitely.
      const bars = [...card.querySelectorAll(':scope > .workspace-windowbar')];
      if (bars.length) {
        const keep = bars.find((bar) => bar.querySelector('.workspace-window-title')?.textContent.trim()) || bars[0];
        for (const bar of bars) if (bar !== keep) bar.remove();
        const title = keep.querySelector('.workspace-window-title');
        if (title) title.textContent = labelFor(card);
      }
      for (const selector of ['.workspace-resize-handle', '.workspace-size-readout']) {
        const duplicates = [...card.querySelectorAll(`:scope > ${selector}`)];
        for (const element of duplicates.slice(1)) element.remove();
      }
      if (card.dataset.workspaceReady) {
        if (card.querySelectorAll(':scope > .workspace-resize-handle').length !== 8) addWindowBar(card);
        continue;
      }
      const id = card.classList.contains('audience-setup-card') ? 'sync-check'
        : card.classList.contains('join-card') ? 'join-code'
          : card.classList.contains('crowd-preview-card') ? 'crowd-preview'
              : card.classList.contains('effects-card') ? 'effect-library'
                : card.classList.contains('custom-effect-maker-card') ? 'custom-effects'
                  : card.classList.contains('color-palette-card') ? 'color-palette'
                  : card.classList.contains('keyframe-timeline-card') ? 'keyframe-timeline'
              : card.classList.contains('cue-builder-card') ? 'cue-sheet'
                : card.classList.contains('live-controls-card') ? 'show-controls'
                  : card.classList.contains('activity-card') ? 'show-activity' : `window-${children.indexOf(card)}`;
      card.dataset.windowId = id;
      card.dataset.workspaceReady = 'true';
      addWindowBar(card);
      if (root.dataset.workspaceGrid === 'show' && card.parentElement !== root) root.append(card);
      card.addEventListener('pointerdown', () => {
        if (!card.classList.contains('is-free-window') || card.parentElement !== root) return;
        root.append(card); saveWorkspace();
      });
      card.addEventListener('contextmenu', (event) => {
        if (event.target.closest('input,textarea,select,button,a,[contenteditable="true"]')) return;
        event.preventDefault(); activeMenuWindow = card;
        contextMenu.style.left = `${Math.max(8, Math.min(event.clientX, innerWidth - 190))}px`;
        contextMenu.style.top = `${Math.max(8, Math.min(event.clientY, innerHeight - 94))}px`;
        contextMenu.classList.remove('hidden');
      });
    }
    if (root.dataset.workspaceGrid === 'show') children.forEach((card) => root.append(card));
    root.classList.add('workspace-grid');
    defaultOrders.set(root.dataset.workspaceGrid, [...root.querySelectorAll(':scope > .workspace-window')].map((node) => node.dataset.windowId));
    defaultHidden.set(root.dataset.workspaceGrid, [...root.querySelectorAll(':scope > .workspace-window.is-hidden-window')].map((node) => node.dataset.windowId));
    const saved = workspaceState[root.dataset.workspaceGrid];
    if (saved?.order?.length) {
      const byId = new Map([...root.querySelectorAll(':scope > .workspace-window')].map((node) => [node.dataset.windowId, node]));
      const ordered = [], seen = new Set();
      for (const id of Array.isArray(saved.order) ? saved.order : []) if (byId.has(id) && !seen.has(id)) { ordered.push(byId.get(id)); seen.add(id); }
      for (const [id, card] of byId) if (!seen.has(id)) ordered.push(card);
      ordered.forEach((card) => root.append(card));
    }
    for (const id of saved?.hidden || []) root.querySelector(`:scope > [data-window-id="${CSS.escape(id)}"]`)?.classList.add('is-hidden-window');
    for (const id of saved?.minimized || []) {
      const card = root.querySelector(`:scope > [data-window-id="${CSS.escape(id)}"]`);
      if (card) { card.classList.add('is-minimized-window'); updateMinimizeControl(card, true); }
    }
    for (const [id, size] of Object.entries(saved?.sizes || {})) {
      const card = root.querySelector(`:scope > [data-window-id="${CSS.escape(id)}"]`);
      if (!card) continue;
      if (Number.isInteger(size.columns) && size.columns >= 2 && size.columns <= 12) setWindowColumns(card, size.columns);
      if (Number.isInteger(size.width) && size.width >= 280 && size.width <= 2400) setWindowWidth(card, size.width);
      if (Number.isInteger(size.height) && size.height >= 192 && size.height <= 1024) setWindowHeight(card, size.height);
    }
    for (const [id, position] of Object.entries(saved?.free || {})) {
      const card = root.querySelector(`:scope > [data-window-id="${CSS.escape(id)}"]`);
      if (!card || !Number.isFinite(position?.x) || !Number.isFinite(position?.y)) continue;
      setFreePosition(card, Math.max(0, position.x), Math.max(0, position.y), Math.max(280, Number(position.width) || card.getBoundingClientRect().width));
    }
  }
  saveWorkspace();
}
function updateDragField(event) {
  const bounds = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty('--pointer-x', `${event.clientX - bounds.left}px`);
  event.currentTarget.style.setProperty('--pointer-y', `${event.clientY - bounds.top}px`);
}
function defaultColumns(card) {
  if (card.classList.contains('cue-builder-card') || card.classList.contains('keyframe-timeline-card')) return 12;
  if (card.classList.contains('custom-effect-maker-card')) return 8;
  if (card.classList.contains('color-palette-card')) return 4;
  if (card.classList.contains('audience-setup-card') || card.classList.contains('live-controls-card')) return 8;
  if (card.classList.contains('join-card') || card.classList.contains('activity-card')) return 4;
  if (card.classList.contains('crowd-preview-card')) return 7;
  if (card.classList.contains('effects-card')) return 5;
  return 6;
}
function setWindowColumns(card, columns) {
  card.dataset.windowColumns = String(columns);
  card.style.setProperty('--window-columns', String(columns));
  clearWindowWidth(card);
}
function setWindowWidth(card, width) {
  card.removeAttribute('data-window-columns'); card.style.removeProperty('--window-columns');
  card.dataset.windowWidth = String(Math.round(width));
  card.style.setProperty('--window-width', `${Math.round(width)}px`);
}
function clearWindowWidth(card) { delete card.dataset.windowWidth; card.style.removeProperty('--window-width'); }
function setWindowHeight(card, height) {
  card.dataset.windowHeight = String(height);
  card.style.setProperty('--window-height', `${height}px`);
}
function snapToGrid(value, step, min, max) {
  const minSnap = Math.ceil(min / step) * step;
  const maxSnap = Math.floor(max / step) * step;
  return Math.max(minSnap, Math.min(maxSnap, Math.round(value / step) * step));
}
function updateResizeReadout(state = resizeState) {
  if (!state?.card || !state.readout) return;
  const rect = state.card.getBoundingClientRect();
  const width = Math.round(rect.width), height = Math.round(rect.height);
  const columns = Number(state.card.dataset.windowColumns) || state.gridColumns;
  const free = state.card.classList.contains('is-free-window');
  state.readout.textContent = `${free ? 'FREE' : `${columns} COL`} · ${width} × ${height} px`;
}
function setFreePosition(card, x, y, width) {
  card.classList.add('is-free-window');
  card.dataset.freeX = String(Math.round(x)); card.dataset.freeY = String(Math.round(y)); card.dataset.freeWidth = String(Math.round(width));
  card.style.setProperty('--free-left', `${Math.round(x)}px`); card.style.setProperty('--free-top', `${Math.round(y)}px`); card.style.setProperty('--free-width', `${Math.round(width)}px`);
}
function clearFreePosition(card) {
  card.classList.remove('is-free-window');
  for (const key of ['freeX','freeY','freeWidth']) delete card.dataset[key];
  for (const property of ['--free-left','--free-top','--free-width']) card.style.removeProperty(property);
}
function captureLayout(root) {
  return new Map([...root.querySelectorAll(':scope > .workspace-window:not(.is-hidden-window)')].map((node) => [node, node.getBoundingClientRect()]));
}
function animateReflow(root, before) {
  requestAnimationFrame(() => {
    const changes = [];
    for (const [node, oldRect] of before) {
      if (!node.isConnected || node.parentElement !== root) continue;
      const next = node.getBoundingClientRect(), dx = oldRect.left - next.left, dy = oldRect.top - next.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      node.style.transition = 'none'; node.style.transform = `translate(${dx}px,${dy}px)`; node.style.filter = 'blur(.8px)'; changes.push(node);
    }
    if (!changes.length) return;
    root.getBoundingClientRect();
    requestAnimationFrame(() => changes.forEach((node) => {
      node.style.transition = 'transform 260ms cubic-bezier(.16,1,.3,1), filter 190ms ease-out';
      node.style.transform = ''; node.style.filter = '';
      setTimeout(() => { node.style.transition = ''; }, 280);
    }));
  });
}
function startDrag(event) {
  if (event.button !== 0 || !event.isPrimary || event.target.closest('button') || resizeState || movingWindow || draggedWindow) return;
  const card = event.currentTarget.closest('.workspace-window');
  if (!card) return;
  event.preventDefault(); event.stopPropagation();
  const root = card.closest('.workspace-grid');
  if (card.classList.contains('is-free-window') && card.parentElement === root) root.append(card);
  document.body.classList.add('workspace-gesture-active');
  movingWindow = card; card.classList.add('is-window-held');
  const rect = card.getBoundingClientRect();
  pointerOrigin = { x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, id: event.pointerId, grabX: event.clientX - rect.left, grabY: event.clientY - rect.top, rect, captureTarget: event.currentTarget };
  card.style.setProperty('--glass-x', `${Math.round((event.clientX - rect.left) / Math.max(1, rect.width) * 100)}%`);
  card.style.setProperty('--glass-y', `${Math.round((event.clientY - rect.top) / Math.max(1, rect.height) * 100)}%`);
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.addEventListener('lostpointercapture', endDrag, { once: true });
  } catch {}
  window.addEventListener('pointermove', dragMove, true);
  window.addEventListener('pointerup', endDrag, { once: true, capture: true });
  window.addEventListener('pointercancel', endDrag, { once: true, capture: true });
}
function startResize(event) {
  if (event.button !== 0 || !event.isPrimary || resizeState || movingWindow || draggedWindow) return;
  const card = event.currentTarget.closest('.workspace-window'), root = card?.closest('.workspace-grid');
  if (!card || !root) return;
  event.preventDefault(); event.stopPropagation();
  if (card.classList.contains('is-free-window')) root.append(card);
  document.body.classList.add('workspace-gesture-active');
  const rect = card.getBoundingClientRect(), columns = Number(card.dataset.windowColumns) || defaultColumns(card);
  const gap = Number.parseFloat(getComputedStyle(root).columnGap) || 0;
  const gridColumns = getComputedStyle(root).gridTemplateColumns.split(' ').length || 12;
  resizeState = {
    card, root, readout: card.querySelector('.workspace-size-readout'), id: event.pointerId,
    x: event.clientX, y: event.clientY, width: rect.width, height: rect.height,
    columns, gridColumns, responsive: innerWidth <= 860,
    columnWidth: (root.clientWidth - gap * (gridColumns - 1)) / gridColumns + gap,
    edge: event.currentTarget.dataset.resizeEdge,
    captureTarget: event.currentTarget,
    freeX: Number(card.dataset.freeX) || 0, freeY: Number(card.dataset.freeY) || 0,
  };
  card.classList.add('is-resizing-window', 'is-window-held'); resizeState.readout?.setAttribute('aria-hidden', 'false');
  root.classList.add('is-resizing'); updateResizeReadout();
  try {
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.addEventListener('lostpointercapture', endResize, { once: true });
  } catch {}
  window.addEventListener('pointermove', resizeMove, true);
  window.addEventListener('pointerup', endResize, { once: true, capture: true });
  window.addEventListener('pointercancel', endResize, { once: true, capture: true });
}
function resizeMove(event) {
  if (!resizeState || event.pointerId !== resizeState.id) return;
  event.preventDefault();
  const { card, root, x, y, width, height, columns, gridColumns, responsive, columnWidth, edge, freeX, freeY } = resizeState;
  const deltaX = (event.clientX - x) * (edge.includes('w') ? -1 : 1);
  const deltaY = (event.clientY - y) * (edge.includes('n') ? -1 : 1);
  const free = card.classList.contains('is-free-window');
  if (edge.includes('e') || edge.includes('w')) {
    if (free) {
      const maxWidth = Math.max(280, root.clientWidth - freeX);
      const nextWidth = event.shiftKey
        ? Math.max(280, Math.min(maxWidth, width + deltaX))
        : snapToGrid(width + deltaX, 32, 280, maxWidth);
      setFreePosition(card, edge.includes('w') ? freeX + width - nextWidth : freeX, freeY, nextWidth);
    } else if (responsive) {
      const maxWidth = Math.max(280, root.clientWidth);
      const nextWidth = event.shiftKey
        ? Math.max(280, Math.min(maxWidth, width + deltaX))
        : snapToGrid(width + deltaX, 32, 280, maxWidth);
      setWindowWidth(card, nextWidth);
    } else if (event.shiftKey) {
      setWindowWidth(card, Math.max(280, Math.min(root.clientWidth, width + deltaX)));
    } else {
      const nextColumns = Math.max(2, Math.min(gridColumns, columns + Math.round(deltaX / Math.max(1, columnWidth))));
      setWindowColumns(card, nextColumns);
    }
  }
  if (edge.includes('n') || edge.includes('s')) {
    const maxHeight = Math.max(192, Math.min(1024, root.clientHeight - freeY));
    const nextHeight = event.shiftKey
      ? Math.max(192, Math.min(maxHeight, height + deltaY))
      : snapToGrid(height + deltaY, 32, 192, maxHeight);
    setWindowHeight(card, nextHeight);
    if (free && edge.includes('n')) setFreePosition(card, freeX, freeY + height - nextHeight, Number(card.dataset.freeWidth) || width);
  }
  root.classList.add('is-resizing'); updateResizeReadout();
}
function endResize(event) {
  if (event && resizeState && event.pointerId !== resizeState.id) return;
  window.removeEventListener('pointermove', resizeMove, true);
  window.removeEventListener('pointerup', endResize, true); window.removeEventListener('pointercancel', endResize, true);
  if (resizeState) {
    const { card, root, readout, captureTarget } = resizeState;
    captureTarget?.removeEventListener('lostpointercapture', endResize);
    card.classList.remove('is-resizing-window', 'is-window-held'); card.classList.add('is-window-releasing');
    root.classList.remove('is-resizing'); readout?.setAttribute('aria-hidden', 'true');
    setTimeout(() => card.classList.remove('is-window-releasing'), 380); saveWorkspace();
  }
  resizeState = null;
  if (!movingWindow) document.body.classList.remove('workspace-gesture-active');
}
function targetAtPoint(root, x, y) {
  const hovered = document.elementFromPoint(x, y)?.closest('.workspace-window');
  if (hovered && hovered.parentElement === root && !hovered.classList.contains('is-hidden-window')) return hovered;
  let best = null, distance = Infinity;
  for (const node of root.querySelectorAll(':scope > .workspace-window:not(.is-hidden-window)')) {
    const rect = node.getBoundingClientRect(), dx = Math.max(rect.left - x, 0, x - rect.right), dy = Math.max(rect.top - y, 0, y - rect.bottom), d = Math.hypot(dx, dy);
    if (d < distance) { distance = d; best = node; }
  }
  return distance <= 96 ? best : null;
}
function dragMove(event) {
  if (!movingWindow || !pointerOrigin || event.pointerId !== pointerOrigin.id) return;
  event.preventDefault();
  if (!draggedWindow && Math.hypot(event.clientX - pointerOrigin.x, event.clientY - pointerOrigin.y) > 7) {
    draggedWindow = movingWindow;
    const root = draggedWindow.parentElement, before = captureLayout(root), rect = pointerOrigin.rect;
    dragSlot = document.createElement('div'); dragSlot.className = 'workspace-snap-slot';
    dragSlot.style.gridColumn = getComputedStyle(draggedWindow).gridColumn; dragSlot.style.height = `${rect.height}px`;
    root.insertBefore(dragSlot, draggedWindow);
    draggedWindow.classList.remove('is-free-window');
    document.body.append(draggedWindow);
    Object.assign(draggedWindow.style, { position: 'fixed', zIndex: '1000', left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, margin: '0', pointerEvents: 'none', overflow: 'hidden' });
    root.classList.add('is-dragging');
    draggedWindow.classList.add('is-dragging-window');
    animateReflow(root, before);
  }
  if (!draggedWindow) return;
  const root = dragSlot?.parentElement;
  if (!root) return;
  root.classList.toggle('is-free-dragging', event.shiftKey);
  const stepX = event.clientX - pointerOrigin.lastX, stepY = event.clientY - pointerOrigin.lastY;
  pointerOrigin.lastX = event.clientX; pointerOrigin.lastY = event.clientY;
  const tiltX = Math.max(-1.8, Math.min(1.8, -stepY * .12));
  const tiltY = Math.max(-1.8, Math.min(1.8, stepX * .12));
  draggedWindow.style.setProperty('--drag-tilt-x', `${tiltX.toFixed(2)}deg`);
  draggedWindow.style.setProperty('--drag-tilt-y', `${tiltY.toFixed(2)}deg`);
  draggedWindow.style.left = `${event.clientX - pointerOrigin.grabX}px`;
  draggedWindow.style.top = `${event.clientY - pointerOrigin.grabY}px`;
  updateDragField({ currentTarget: root, clientX: event.clientX, clientY: event.clientY });
  const candidate = event.shiftKey ? null : targetAtPoint(root, event.clientX, event.clientY);
  if (candidate !== snapTarget) { snapTarget?.classList.remove('workspace-snap-preview'); snapTarget = candidate; snapTarget?.classList.add('workspace-snap-preview'); }
  if (!candidate) return;
  const rect = candidate.getBoundingClientRect(), horizontal = Math.abs(event.clientX - (rect.left + rect.width / 2)) > Math.abs(event.clientY - (rect.top + rect.height / 2));
  const before = horizontal ? event.clientX < rect.left + rect.width / 2 : event.clientY < rect.top + rect.height / 2;
  const anchor = before ? candidate : candidate.nextElementSibling;
  if (anchor !== dragSlot && anchor !== dragSlot?.nextElementSibling) {
    const old = captureLayout(root);
    if (anchor) root.insertBefore(dragSlot, anchor); else root.append(dragSlot);
    animateReflow(root, old);
  }
}
function endDrag(event) {
  if (event && pointerOrigin && event.pointerId !== pointerOrigin.id) return;
  window.removeEventListener('pointermove', dragMove, true);
  window.removeEventListener('pointerup', endDrag, true); window.removeEventListener('pointercancel', endDrag, true);
  pointerOrigin?.captureTarget?.removeEventListener('lostpointercapture', endDrag);
  if (draggedWindow) {
    const root = dragSlot?.parentElement, before = root ? captureLayout(root) : new Map();
    snapTarget?.classList.remove('workspace-snap-preview'); snapTarget = null;
    const freeDrop = !!(event?.shiftKey && root);
    const freeRect = freeDrop ? draggedWindow.getBoundingClientRect() : null;
    const rootRect = freeDrop ? root.getBoundingClientRect() : null;
    for (const prop of ['position','zIndex','left','top','width','height','margin','pointerEvents','overflow']) draggedWindow.style.removeProperty(prop.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
    draggedWindow.classList.remove('is-dragging-window');
    draggedWindow.style.removeProperty('--drag-tilt-x'); draggedWindow.style.removeProperty('--drag-tilt-y');
    draggedWindow.style.removeProperty('--glass-x'); draggedWindow.style.removeProperty('--glass-y');
    if (freeDrop) {
      dragSlot?.remove(); root.append(draggedWindow);
      setFreePosition(draggedWindow, freeRect.left - rootRect.left - root.clientLeft + root.scrollLeft, freeRect.top - rootRect.top - root.clientTop + root.scrollTop, freeRect.width);
    } else {
      clearFreePosition(draggedWindow);
      if (dragSlot?.parentElement) dragSlot.replaceWith(draggedWindow);
    }
    const droppedWindow = draggedWindow; droppedWindow.classList.remove('is-window-held'); droppedWindow.classList.add('is-dropping-window', 'is-window-releasing'); setTimeout(() => droppedWindow.classList.remove('is-dropping-window', 'is-window-releasing'), 380);
    root?.classList.remove('is-dragging');
    root?.classList.remove('is-free-dragging');
    if (root) animateReflow(root, before);
    saveWorkspace();
  }
  if (movingWindow) {
    movingWindow.style.removeProperty('--glass-x'); movingWindow.style.removeProperty('--glass-y');
    const releasedWindow = movingWindow;
    releasedWindow.classList.remove('is-window-held'); releasedWindow.classList.add('is-window-releasing');
    setTimeout(() => releasedWindow.classList.remove('is-window-releasing'), 380);
  }
  draggedWindow = null; movingWindow = null; pointerOrigin = null; dragSlot = null;
  if (!resizeState) document.body.classList.remove('workspace-gesture-active');
}
function resizeByKeyboard(event) {
  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
  const card = event.currentTarget.closest('.workspace-window'), root = card?.closest('.workspace-grid');
  if (!card || !root) return;
  const edge = event.currentTarget.dataset.resizeEdge;
  const horizontal = event.key === 'ArrowLeft' ? -32 : event.key === 'ArrowRight' ? 32 : 0;
  const vertical = event.key === 'ArrowUp' ? -32 : event.key === 'ArrowDown' ? 32 : 0;
  if ((horizontal && !/[ew]/.test(edge)) || (vertical && !/[ns]/.test(edge)) || (!horizontal && !vertical)) return;
  event.preventDefault();
  const rect = card.getBoundingClientRect(), columns = Number(card.dataset.windowColumns) || defaultColumns(card);
  const gap = Number.parseFloat(getComputedStyle(root).columnGap) || 0;
  const gridColumns = getComputedStyle(root).gridTemplateColumns.split(' ').length || 12;
  resizeState = {
    card, root, readout: card.querySelector('.workspace-size-readout'), edge, id: -1,
    x: 0, y: 0, width: rect.width, height: rect.height, columns, gridColumns,
    responsive: innerWidth <= 860, columnWidth: (root.clientWidth - gap * (gridColumns - 1)) / gridColumns + gap,
    freeX: Number(card.dataset.freeX) || 0, freeY: Number(card.dataset.freeY) || 0,
  };
  card.classList.add('is-resizing-window'); resizeState.readout?.setAttribute('aria-hidden', 'false');
  root.classList.add('is-resizing');
  resizeMove({ pointerId: -1, clientX: horizontal, clientY: vertical, shiftKey: event.shiftKey });
  endResize();
}
function cancelWorkspaceGesture() {
  if (movingWindow || draggedWindow) endDrag();
  if (resizeState) endResize();
}
function hideWindow(card) {
  card.classList.remove('is-minimized-window'); updateMinimizeControl(card, false); card.classList.add('is-hidden-window'); contextMenu.classList.add('hidden');
  saveWorkspace();
}
function updateMinimizeControl(card, minimized) {
  const button = card.querySelector('.workspace-minimize');
  if (!button) return;
  const label = card.dataset.windowLabel;
  button.setAttribute('aria-label', `${minimized ? 'Restore' : 'Minimize'} ${label}`);
  button.setAttribute('aria-expanded', String(!minimized));
  button.title = minimized ? 'Restore window' : 'Minimize';
  button.innerHTML = minimized ? ICONS.restore : ICONS.minimize;
}
function toggleMinimize(card) {
  const minimized = card.classList.toggle('is-minimized-window');
  updateMinimizeControl(card, minimized);
  saveWorkspace();
}
function restoreWindows() {
  document.querySelectorAll('.is-hidden-window,.is-minimized-window').forEach((node) => {
    node.classList.remove('is-hidden-window', 'is-minimized-window'); updateMinimizeControl(node, false);
  });
  contextMenu.classList.add('hidden'); saveWorkspace();
}
function renderWindowSettings() {
  const list = preferenceDialog.querySelector('.workspace-window-list');
  if (!list) return;
  list.replaceChildren();
  for (const root of roots) {
    const group = document.createElement('div'); group.className = 'workspace-preference-group';
    const heading = document.createElement('h4'); heading.textContent = root.dataset.workspaceGrid; group.append(heading);
    for (const card of root.querySelectorAll(':scope > .workspace-window')) {
      const label = document.createElement('label'); label.className = 'workspace-preference-item';
      const name = document.createElement('span'); name.textContent = card.dataset.windowLabel;
      const checkbox = document.createElement('input'); checkbox.type = 'checkbox'; checkbox.checked = !card.classList.contains('is-hidden-window');
      checkbox.setAttribute('aria-label', `Show ${card.dataset.windowLabel}`);
      checkbox.addEventListener('change', () => { card.classList.toggle('is-hidden-window', !checkbox.checked); saveWorkspace(); });
      label.append(name, checkbox); group.append(label);
    }
    list.append(group);
  }
}
function renderWorkspacePresets(selectedId = '') {
  const select = preferenceDialog.querySelector('#workspace-layout-select');
  if (!select) return;
  select.replaceChildren(new Option(workspacePresets.length ? 'Choose a saved layout' : 'No saved layouts', ''));
  for (const preset of workspacePresets) select.add(new Option(preset.name, preset.id));
  if (workspacePresets.some((preset) => preset.id === selectedId)) select.value = selectedId;
  preferenceDialog.querySelector('#load-workspace-layout').disabled = !select.value;
  preferenceDialog.querySelector('#delete-workspace-layout').disabled = !select.value;
}
function saveWorkspacePreset() {
  const input = preferenceDialog.querySelector('#workspace-layout-name'), name = input.value.trim();
  const status = preferenceDialog.querySelector('#workspace-layout-status');
  if (!name) { status.textContent = 'Enter a name for this layout.'; input.focus(); return; }
  saveWorkspace();
  const preset = { id: crypto.randomUUID(), name: name.slice(0, 40), state: JSON.parse(JSON.stringify(workspaceState)) };
  workspacePresets = [preset, ...workspacePresets.filter((item) => item.name.toLocaleLowerCase() !== preset.name.toLocaleLowerCase())].slice(0, 20);
  try { localStorage.setItem(LAYOUT_PRESETS_KEY, JSON.stringify(workspacePresets)); renderWorkspacePresets(preset.id); status.textContent = `“${preset.name}” saved for this browser.`; input.value = ''; }
  catch { status.textContent = 'This browser could not save the layout.'; }
}
function loadWorkspacePreset() {
  const id = preferenceDialog.querySelector('#workspace-layout-select').value, preset = workspacePresets.find((item) => item.id === id);
  if (!preset) return;
  applyWorkspaceSnapshot(preset.state);
  preferenceDialog.querySelector('#workspace-layout-status').textContent = `“${preset.name}” applied.`;
}
function deleteWorkspacePreset() {
  const id = preferenceDialog.querySelector('#workspace-layout-select').value;
  if (!id) return;
  workspacePresets = workspacePresets.filter((item) => item.id !== id);
  try { localStorage.setItem(LAYOUT_PRESETS_KEY, JSON.stringify(workspacePresets)); } catch {}
  renderWorkspacePresets(); preferenceDialog.querySelector('#workspace-layout-status').textContent = 'Saved layout deleted.';
}
const CUSTOM_THEMES_KEY = 'lightsync.controller.custom-themes.v1';
const CUSTOM_THEME_VARS = ['bg', 'panel', 'raised', 'line', 'text', 'action'];
const readCustomThemes = () => { try { const list = JSON.parse(localStorage.getItem(CUSTOM_THEMES_KEY) || '[]'); return Array.isArray(list) ? list.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.length <= 32 && CUSTOM_THEME_VARS.every((key) => /^#[\da-f]{6}$/i.test(item.colors?.[key] || ''))).slice(0, 12) : []; } catch { return []; } };
let customThemes = readCustomThemes();
function renderCustomThemes(selected = '') {
  const select = preferenceDialog.querySelector('#saved-theme-select'); if (!select) return;
  select.replaceChildren(new Option('Saved themes', ''), ...customThemes.map((theme) => new Option(theme.name, theme.id)));
  if (customThemes.some((theme) => theme.id === selected)) select.value = selected;
  preferenceDialog.querySelector('#load-custom-theme').disabled = !select.value;
  preferenceDialog.querySelector('#delete-custom-theme').disabled = !select.value;
}
function setTheme(theme) {
  const body = document.body;
  const custom = customThemes.find((item) => item.id === theme);
  const preset = ['dark', 'light', 'aurora', 'ember'].includes(theme) ? theme : 'dark';
  body.dataset.theme = custom ? 'custom' : preset;
  for (const key of CUSTOM_THEME_VARS) body.style.removeProperty(`--desk-${key}`);
  if (custom) for (const key of CUSTOM_THEME_VARS) body.style.setProperty(`--desk-${key}`, custom.colors[key]);
  try { localStorage.setItem(THEME_KEY, custom ? custom.id : preset); } catch {}
  preferenceDialog.querySelectorAll('[data-theme-choice]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preset)));
  if (custom) { preferenceDialog.querySelectorAll('[data-theme-choice]').forEach((button) => button.setAttribute('aria-pressed', 'false')); renderCustomThemes(custom.id); }
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = custom?.colors.bg || (preset === 'light' ? '#f2f1ec' : preset === 'ember' ? '#1a0d09' : preset === 'aurora' ? '#0d1020' : '#090909');
  window.dispatchEvent(new Event('crowdsync:theme'));
}
function setWorkspaceMode(mode){if(!['tabs','all'].includes(mode))return;document.body.dataset.workspaceMode=mode;try{localStorage.setItem(WORKSPACE_MODE_KEY,mode)}catch{}preferenceDialog.querySelectorAll('[data-workspace-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.workspaceMode===mode)));document.dispatchEvent(new Event('crowdsync:workspace-mode'))}
function setPerformanceMode(enabled) {
  document.body.dataset.performance = enabled ? 'reduced' : 'full';
  preferenceDialog.querySelector('#performance-mode').checked = enabled;
  try { localStorage.setItem(PERFORMANCE_KEY, enabled ? 'reduced' : 'full'); } catch {}
}

setupRoots();
try { setTheme(localStorage.getItem(THEME_KEY) || 'dark'); setPerformanceMode(localStorage.getItem(PERFORMANCE_KEY) === 'reduced'); setWorkspaceMode(localStorage.getItem(WORKSPACE_MODE_KEY) || 'tabs'); } catch { setTheme('dark'); setPerformanceMode(false); setWorkspaceMode('tabs'); }
prefsButton?.addEventListener('click', () => { renderWindowSettings(); preferenceDialog.showModal(); });
renderWorkspacePresets();
preferenceDialog.querySelector('#save-workspace-layout').addEventListener('click', saveWorkspacePreset);
preferenceDialog.querySelector('#load-workspace-layout').addEventListener('click', loadWorkspacePreset);
preferenceDialog.querySelector('#delete-workspace-layout').addEventListener('click', deleteWorkspacePreset);
preferenceDialog.querySelector('#workspace-layout-select').addEventListener('change', () => renderWorkspacePresets(preferenceDialog.querySelector('#workspace-layout-select').value));
preferenceDialog.querySelectorAll('[data-workspace-mode]').forEach((button) => button.addEventListener('click', () => setWorkspaceMode(button.dataset.workspaceMode)));
preferenceDialog.querySelectorAll('[data-theme-choice]').forEach((button) => button.addEventListener('click', () => setTheme(button.dataset.themeChoice)));
renderCustomThemes();
preferenceDialog.querySelector('#saved-theme-select').addEventListener('change', () => renderCustomThemes(preferenceDialog.querySelector('#saved-theme-select').value));
preferenceDialog.querySelector('#load-custom-theme').addEventListener('click', () => setTheme(preferenceDialog.querySelector('#saved-theme-select').value));
preferenceDialog.querySelector('#save-custom-theme').addEventListener('click', () => {
  const nameInput = preferenceDialog.querySelector('#custom-theme-name'), name = nameInput.value.trim().slice(0, 32);
  const status = preferenceDialog.querySelector('#theme-status');
  if (!name) { status.textContent = 'Enter a name for your theme.'; nameInput.focus(); return; }
  const colors = Object.fromEntries([...preferenceDialog.querySelectorAll('[data-theme-color]')].map((input) => [input.dataset.themeColor, input.value]));
  const id = `theme-${globalThis.crypto?.randomUUID?.() || Date.now().toString(36)}`;
  customThemes = [{ id, name, colors }, ...customThemes.filter((item) => item.name.toLocaleLowerCase() !== name.toLocaleLowerCase())].slice(0, 12);
  try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(customThemes)); nameInput.value = ''; renderCustomThemes(id); setTheme(id); status.textContent = `“${name}” saved and applied.`; }
  catch { status.textContent = 'This browser could not save the theme.'; }
});
preferenceDialog.querySelector('#delete-custom-theme').addEventListener('click', () => {
  const select = preferenceDialog.querySelector('#saved-theme-select'), id = select.value;
  if (!id) return;
  customThemes = customThemes.filter((item) => item.id !== id);
  try { localStorage.setItem(CUSTOM_THEMES_KEY, JSON.stringify(customThemes)); } catch {}
  renderCustomThemes();
  if (localStorage.getItem(THEME_KEY) === id) setTheme('dark');
  preferenceDialog.querySelector('#theme-status').textContent = 'Saved theme deleted.';
});
preferenceDialog.querySelector('#performance-mode').addEventListener('change', (event) => setPerformanceMode(event.target.checked));
preferenceDialog.querySelector('.restore-all').addEventListener('click', restoreWindows);
preferenceDialog.querySelector('.reset-layout').addEventListener('click', () => {
  for (const root of roots) {
    const byId = new Map([...root.querySelectorAll(':scope > .workspace-window')].map((node) => [node.dataset.windowId, node]));
    for (const id of defaultOrders.get(root.dataset.workspaceGrid) || []) if (byId.has(id)) root.append(byId.get(id));
    for (const node of byId.values()) {
      node.classList.toggle('is-hidden-window', (defaultHidden.get(root.dataset.workspaceGrid) || []).includes(node.dataset.windowId));
      node.classList.remove('is-minimized-window');
      updateMinimizeControl(node, false);
      node.classList.remove('is-resized-window'); node.removeAttribute('data-window-columns'); node.removeAttribute('data-window-width'); node.removeAttribute('data-window-height');
      node.style.removeProperty('--window-columns'); node.style.removeProperty('--window-width'); node.style.removeProperty('--window-height');
      clearFreePosition(node);
    }
  }
  try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(THEME_KEY); localStorage.removeItem(PERFORMANCE_KEY); } catch {}
  setTheme('dark'); setPerformanceMode(false); saveWorkspace(); renderWindowSettings();
});
contextMenu.addEventListener('click', (event) => {
  const action = event.target.closest('[data-action]')?.dataset.action;
  if (action === 'hide' && activeMenuWindow) hideWindow(activeMenuWindow);
  if (action === 'restore') restoreWindows();
});
document.addEventListener('pointerdown', (event) => { if (!contextMenu.contains(event.target)) contextMenu.classList.add('hidden'); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape') contextMenu.classList.add('hidden'); });
window.addEventListener('blur', cancelWorkspaceGesture);
document.addEventListener('visibilitychange', () => { if (document.hidden) cancelWorkspaceGesture(); });

function openWorkspaceWindow(id) {
  const card = document.querySelector(`.workspace-window[data-window-id="${CSS.escape(id)}"]`);
  if (!card) return;
  card.classList.remove('is-hidden-window', 'is-minimized-window');
  const root = card.closest('[data-workspace-grid]');
  const step = root?.dataset.workspaceGrid;
  if (step && document.body.dataset.workspaceMode !== 'all') document.querySelector(`[data-step="${CSS.escape(step)}"]`)?.click();
  addWindowDialog.close(); saveWorkspace();
  requestAnimationFrame(() => { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('workspace-window-opened'); setTimeout(() => card.classList.remove('workspace-window-opened'), 900); });
}
addWindowButton.addEventListener('click', () => addWindowDialog.showModal());
addWindowDialog.querySelector('.square-icon').addEventListener('click', (event) => { event.preventDefault(); addWindowDialog.close(); });
addWindowDialog.querySelectorAll('[data-add-window]').forEach((button) => button.addEventListener('click', () => openWorkspaceWindow(button.dataset.addWindow)));
