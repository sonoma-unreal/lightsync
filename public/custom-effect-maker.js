const STORAGE_KEY = 'lightsync.custom-effects.v1';
const MAX_STEPS = 24;
const MAX_DURATION_MS = 10 * 60 * 1000;
const MIN_STEP_MS = 1_000;
const MAX_STEP_MS = 60_000;
const HEX = /^#[\da-f]{6}$/i;
const RETIRED_EFFECTS = new Map([['wave', 'Stadium wave'], ['ripple', 'Ripple'], ['comet', 'Comet'], ['chase', 'Chase']]);

const boundedSteps = (steps, effects) => {
  if (!Array.isArray(steps)) return [];
  const knownEffects = new Set(effects.map(([id]) => id));
  return steps.slice(0, MAX_STEPS).map((step) => ({
    effect: knownEffects.has(step?.effect) || RETIRED_EFFECTS.has(step?.effect) ? step.effect : effects[0]?.[0] || 'pulse',
    rate: Math.max(.25, Math.min(1.5, Number.isFinite(Number(step?.rate)) ? Number(step.rate) : 1)),
    screenColor: HEX.test(step?.screenColor || '') ? step.screenColor : '#25c3e8',
    accentColor: HEX.test(step?.accentColor || '') ? step.accentColor : '#a855f7',
    holdMs: Math.max(MIN_STEP_MS, Math.min(MAX_STEP_MS, Math.round(Number(step?.holdMs) || 2_000))),
  }));
};

export function buildCustomEffectPlan(steps, effects, maxRateFor = () => 1.5) {
  const sequence = boundedSteps(steps, effects);
  if (!sequence.length) throw new Error('Add at least one look to the custom effect.');
  let at = 0;
  const cues = sequence.map((step) => {
    const cap = Number(maxRateFor(step.effect));
    const rate = cap > 0 ? Math.min(step.rate, cap) : 0;
    const cue = { at, effect: step.effect, rate, screenColor: step.screenColor, accentColor: step.accentColor, group: null };
    at += step.holdMs;
    return cue;
  });
  if (at > MAX_DURATION_MS) throw new Error('Keep the custom effect under 10 minutes.');
  return { durationMs: at, cues };
}

function readSavedEffects(effects) {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    if (!Array.isArray(stored)) return [];
    return stored.filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string' && item.name.trim() && item.name.length <= 40)
      .slice(0, 20).map((item) => ({ id: item.id, name: item.name.trim(), steps: boundedSteps(item.steps, effects) })).filter((item) => item.steps.length);
  } catch { return []; }
}

const makeId = () => globalThis.crypto?.randomUUID?.() || `effect-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const makeLabel = (text) => { const label = document.createElement('label'); label.textContent = text; return label; };

/** A cue-based maker: saved designs become the existing safety-validated show-plan format. */
export function initCustomEffectMaker({ effects, maxRateFor = () => 1.5, onApply = () => false } = {}) {
  const form = document.querySelector('#custom-effect-step-form');
  const list = document.querySelector('#custom-effect-timeline');
  const pattern = document.querySelector('#custom-effect-pattern');
  const load = document.querySelector('#custom-effect-load');
  const nameInput = document.querySelector('#custom-effect-name');
  const removeSaved = document.querySelector('#custom-effect-delete');
  const stepCount = document.querySelector('#custom-effect-step-count');
  const summary = document.querySelector('#custom-effect-summary');
  const applyButton = document.querySelector('#custom-effect-apply');
  if (!form || !list || !pattern || !effects?.length) return { apply: () => false };

  const catalog = effects.map(([id, label]) => [String(id), String(label)]);
  pattern.replaceChildren(...catalog.map(([id, label]) => new Option(label, id)));
  let steps = [{ effect: catalog[0][0], rate: 1, screenColor: '#25c3e8', accentColor: '#a855f7', holdMs: 2_000 }], selectedStep = 0;
  let saved = readSavedEffects(catalog), activeSavedId = '';

  function updateSavedChoices() {
    const selected = load.value;
    load.replaceChildren(new Option(saved.length ? 'Load saved effect…' : 'No saved effects', ''));
    for (const effect of saved) load.add(new Option(effect.name, effect.id));
    if (saved.some((effect) => effect.id === selected)) load.value = selected;
    removeSaved.disabled = !load.value;
  }

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(saved.slice(0, 20))); updateSavedChoices(); }
    catch { summary.textContent = 'This browser could not save custom effects.'; }
  }

  function currentPlan() {
    return buildCustomEffectPlan(steps, catalog, (effect) => maxRateFor(effect));
  }

  function render() {
    list.replaceChildren();
    let duration = 0;
    for (const [index, step] of steps.entries()) {
      const row = document.createElement('li'); row.className = 'custom-effect-step'; row.dataset.index = String(index);
      row.addEventListener('focusin', () => { selectedStep = index; drawTimeline(); });
      const order = document.createElement('span'); order.className = 'custom-effect-step-number'; order.textContent = String(index + 1).padStart(2, '0');
      const controls = document.createElement('div'); controls.className = 'custom-effect-step-controls';
      const typeLabel = makeLabel('Pattern'), select = document.createElement('select'); select.setAttribute('aria-label', `Look ${index + 1} pattern`);
      for (const [id, label] of catalog) select.add(new Option(label, id));
      if (!catalog.some(([id]) => id === step.effect)) { const legacy = new Option(`${RETIRED_EFFECTS.get(step.effect) || 'Legacy effect'} · replace to edit`, step.effect); legacy.disabled = true; select.add(legacy); }
      select.value = step.effect;
      select.addEventListener('change', () => { step.effect = select.value; render(); }); typeLabel.append(select);
      const primaryLabel = makeLabel('Primary'), primary = document.createElement('input'); primary.type = 'color'; primary.value = step.screenColor; primary.setAttribute('aria-label', `Look ${index + 1} primary color`); primary.addEventListener('input', () => { step.screenColor = primary.value; drawTimeline(); }); primaryLabel.append(primary);
      const accentLabel = makeLabel('Accent'), accent = document.createElement('input'); accent.type = 'color'; accent.value = step.accentColor; accent.setAttribute('aria-label', `Look ${index + 1} accent color`); accent.addEventListener('input', () => { step.accentColor = accent.value; drawTimeline(); }); accentLabel.append(accent);
      const rateLabel = makeLabel('Cycle'), rate = document.createElement('input'); rate.type = 'range'; rate.min = '667'; rate.max = '4000'; rate.step = '10'; rate.value = String(Math.round(1000 / step.rate / 10) * 10); rate.setAttribute('aria-label', `Look ${index + 1} cycle interval`); rateLabel.append(rate); const rateValue = document.createElement('output'); rateValue.textContent = `${rate.value} ms`; rateLabel.append(rateValue); rate.addEventListener('input', () => { rateValue.textContent = `${rate.value} ms`; step.rate = 1000 / Number(rate.value); });
      const holdLabel = makeLabel('Hold'), hold = document.createElement('input'); hold.type = 'number'; hold.min = String(MIN_STEP_MS); hold.max = String(MAX_STEP_MS); hold.step = '500'; hold.value = String(step.holdMs); hold.setAttribute('aria-label', `Look ${index + 1} hold duration in milliseconds`); hold.addEventListener('change', () => { step.holdMs = Math.max(MIN_STEP_MS, Math.min(MAX_STEP_MS, Math.round(Number(hold.value) || MIN_STEP_MS))); hold.value = String(step.holdMs); render(); }); holdLabel.append(hold);
      controls.append(typeLabel, primaryLabel, accentLabel, rateLabel, holdLabel);
      const actions = document.createElement('div'); actions.className = 'custom-effect-step-actions';
      for (const [text, label, delta] of [['↑', `Move look ${index + 1} up`, -1], ['↓', `Move look ${index + 1} down`, 1]]) { const button = document.createElement('button'); button.type = 'button'; button.textContent = text; button.title = label; button.setAttribute('aria-label', label); button.disabled = index + delta < 0 || index + delta >= steps.length; button.addEventListener('click', () => { const [moved] = steps.splice(index, 1); steps.splice(index + delta, 0, moved); render(); }); actions.append(button); }
      const deleteButton = document.createElement('button'); deleteButton.type = 'button'; deleteButton.textContent = '×'; deleteButton.title = `Remove look ${index + 1}`; deleteButton.setAttribute('aria-label', `Remove look ${index + 1}`); deleteButton.disabled = steps.length <= 1; deleteButton.addEventListener('click', () => { steps.splice(index, 1); render(); }); actions.append(deleteButton);
      row.append(order, controls, actions); list.append(row); duration += step.holdMs;
    }
    drawTimeline();
    stepCount.textContent = `${steps.length} / ${MAX_STEPS} LOOKS`;
    applyButton.disabled = !steps.length;
    summary.textContent = `${steps.length} timed ${steps.length === 1 ? 'look' : 'looks'} · ${(duration / 1000).toFixed(1)} sec · safety-capped when applied`;
  }

  function drawTimeline() {
    selectedStep = Math.max(0, Math.min(steps.length - 1, selectedStep));
    for (const [index, step] of steps.entries()) {
      const row = list.querySelector(`[data-index="${index}"]`); if (!row) continue;
      row.style.setProperty('--step-primary', step.screenColor); row.style.setProperty('--step-accent', step.accentColor);
      const label = catalog.find(([id]) => id === step.effect)?.[1] || RETIRED_EFFECTS.get(step.effect) || 'Light';
      row.setAttribute('title', `${label} · ${(step.holdMs / 1000).toFixed(1)} seconds`);
      row.classList.toggle('is-selected', index === selectedStep);
    }
    const visual = document.querySelector('#custom-effect-visual'); if (!visual) return;
    const total = steps.reduce((sum, step) => sum + step.holdMs, 0);
    visual.replaceChildren(...steps.map((step, index) => {
      const clip = document.createElement('button'); clip.type = 'button';
      clip.className = `custom-effect-clip${index === selectedStep ? ' is-selected' : ''}`;
      clip.style.flexGrow = String(step.holdMs / Math.max(1, total) * 100);
      clip.style.setProperty('--clip-primary', step.screenColor); clip.style.setProperty('--clip-accent', step.accentColor);
      clip.setAttribute('role', 'listitem');
      clip.setAttribute('aria-label', `${catalog.find(([id]) => id === step.effect)?.[1] || RETIRED_EFFECTS.get(step.effect) || 'Light'}, ${(step.holdMs / 1000).toFixed(1)} seconds. Select to edit.`);
      const title = document.createElement('strong'), duration = document.createElement('span');
      title.textContent = catalog.find(([id]) => id === step.effect)?.[1] || RETIRED_EFFECTS.get(step.effect) || 'Light'; duration.textContent = `${(step.holdMs / 1000).toFixed(1)} s`;
      clip.append(title, duration);
      clip.addEventListener('click', () => { selectedStep = index; list.querySelector(`[data-index="${index}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); drawTimeline(); });
      clip.draggable = true; clip.addEventListener('dragstart', event => event.dataTransfer.setData('text/plain', String(index)));
      clip.addEventListener('dragover', event => event.preventDefault());
      clip.addEventListener('drop', event => { event.preventDefault(); const from = Number(event.dataTransfer.getData('text/plain')); if (!Number.isInteger(from) || from === index || !steps[from]) return; const [moved] = steps.splice(from, 1); steps.splice(index, 0, moved); selectedStep = index; render(); });
      return clip;
    }));
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (steps.length >= MAX_STEPS) { summary.textContent = `A custom effect can contain at most ${MAX_STEPS} looks.`; return; }
    const holdMs = Math.max(MIN_STEP_MS, Math.min(MAX_STEP_MS, Math.round(Number(document.querySelector('#custom-effect-hold').value) || MIN_STEP_MS)));
    if (steps.reduce((total, step) => total + step.holdMs, 0) + holdMs > MAX_DURATION_MS) { summary.textContent = 'Keep the custom effect under 10 minutes.'; return; }
    steps.push({ effect: pattern.value, rate: 1000 / Number(document.querySelector('#custom-effect-rate').value), screenColor: document.querySelector('#custom-effect-primary').value, accentColor: document.querySelector('#custom-effect-accent').value, holdMs });
    render();
  });
  document.querySelector('#custom-effect-rate').addEventListener('input', (event) => { document.querySelector('#custom-effect-rate-output').textContent = `${event.target.value} ms`; });
  load.addEventListener('change', () => {
    const selected = saved.find((effect) => effect.id === load.value); removeSaved.disabled = !selected;
    if (!selected) return;
    activeSavedId = selected.id; nameInput.value = selected.name; steps = boundedSteps(selected.steps, catalog); render();
  });
  removeSaved.addEventListener('click', () => {
    if (!load.value) return;
    saved = saved.filter((effect) => effect.id !== load.value); activeSavedId = ''; nameInput.value = ''; persist(); load.value = ''; render();
  });
  document.querySelector('#custom-effect-save').addEventListener('click', () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); summary.textContent = 'Give this custom effect a name before saving.'; return; }
    try { currentPlan(); } catch (error) { summary.textContent = error.message; return; }
    const existing = saved.find((effect) => effect.id === activeSavedId || effect.name.toLocaleLowerCase() === name.toLocaleLowerCase());
    const item = { id: existing?.id || makeId(), name: name.slice(0, 40), steps: boundedSteps(steps, catalog) };
    saved = [item, ...saved.filter((effect) => effect.id !== item.id)].slice(0, 20); activeSavedId = item.id; persist(); load.value = item.id; removeSaved.disabled = false;
    summary.textContent = `“${item.name}” saved on this device.`;
  });
  applyButton.addEventListener('click', () => {
    try {
      const plan = currentPlan();
      if (onApply(plan) !== false) summary.textContent = 'Custom effect applied as the current light score.';
    } catch (error) { summary.textContent = error.message; }
  });

  updateSavedChoices(); render();
  return { apply: () => { try { return onApply(currentPlan()) !== false; } catch { return false; } } };
}
