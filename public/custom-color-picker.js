const SAVED_COLORS_KEY = 'lightsync.saved-colors.v1';
const MAX_SAVED_COLORS = 14;
const DEFAULT_COLORS = ['#F04449', '#FF7417', '#FFC21A', '#35D879', '#21CBB7', '#3D82F6', '#665DF2', '#EA4898', '#FF3E67', '#D83DE0', '#8958F2', '#08A6D8', '#10B981', '#84CC16'];
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const isHexColor = value => /^#?[\da-f]{6}$/i.test(String(value || '').trim());
const normalizeHex = value => `#${String(value).trim().replace(/^#/, '').toUpperCase()}`;
const hexToRgb = hex => [1, 3, 5].map(index => Number.parseInt(hex.slice(index, index + 2), 16));
const rgbToHex = rgb => `#${rgb.map(value => Math.round(clamp(value, 0, 255)).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

function rgbToHsv([red, green, blue]) {
  const r = red / 255, g = green / 255, b = blue / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
  let hue = 0;
  if (delta) hue = max === r ? 60 * (((g - b) / delta) % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  return { h: (hue + 360) % 360, s: max ? delta / max : 0, v: max };
}

function hsvToRgb({ h, s, v }) {
  const chroma = v * s, x = chroma * (1 - Math.abs((h / 60) % 2 - 1)), m = v - chroma;
  const segment = Math.floor(h / 60) % 6;
  const rgb = segment === 0 ? [chroma, x, 0] : segment === 1 ? [x, chroma, 0] : segment === 2 ? [0, chroma, x] : segment === 3 ? [0, x, chroma] : segment === 4 ? [x, 0, chroma] : [chroma, 0, x];
  return rgb.map(channel => (channel + m) * 255);
}

function readSavedColors() {
  try {
    const stored = JSON.parse(localStorage.getItem(SAVED_COLORS_KEY) || '[]');
    return Array.isArray(stored) ? [...new Set(stored.filter(isHexColor).map(normalizeHex))].slice(0, MAX_SAVED_COLORS) : [];
  } catch { return []; }
}

export function openCustomColorPicker(initialColor = '#ffffff') {
  const dialog = document.querySelector('#custom-color-dialog');
  const surface = dialog?.querySelector('#custom-color-surface');
  if (!dialog || !surface || dialog.open) return Promise.resolve(null);

  const hueInput = dialog.querySelector('#custom-color-hue');
  const hexInput = dialog.querySelector('#custom-color-hex');
  const swatchList = dialog.querySelector('#custom-color-swatches');
  const marker = surface.querySelector('.custom-color-marker');
  const color = rgbToHsv(hexToRgb(isHexColor(initialColor) ? normalizeHex(initialColor) : '#FFFFFF'));
  let pointerId = null, settled = false, resolveResult;
  let customColors = readSavedColors().filter(savedColor => !DEFAULT_COLORS.includes(savedColor));
  let savedColors = [...DEFAULT_COLORS, ...customColors];
  const promise = new Promise(resolve => { resolveResult = resolve; });
  const hex = () => rgbToHex(hsvToRgb(color));

  const renderSwatches = () => {
    swatchList.replaceChildren();
    for (const savedColor of savedColors) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'custom-color-swatch';
      button.style.setProperty('--saved-color', savedColor);
      button.setAttribute('aria-label', `Use saved color ${savedColor}`);
      button.setAttribute('aria-pressed', String(savedColor === hex()));
      button.title = savedColor;
      button.addEventListener('click', () => {
        Object.assign(color, rgbToHsv(hexToRgb(savedColor)));
        render();
      });
      swatchList.append(button);
    }
    swatchList.hidden = savedColors.length === 0;
  };

  const render = () => {
    const selected = hex();
    const hueColor = `hsl(${color.h} 100% 50%)`;
    surface.style.setProperty('--picker-hue', hueColor);
    hueInput.style.setProperty('--picker-hue', hueColor);
    marker.style.left = `${color.s * 100}%`;
    marker.style.top = `${(1 - color.v) * 100}%`;
    surface.setAttribute('aria-valuetext', `${selected}, saturation ${Math.round(color.s * 100)}%, brightness ${Math.round(color.v * 100)}%`);
    hueInput.value = String(Math.round(color.h));
    hueInput.setAttribute('aria-valuetext', `${Math.round(color.h)} degrees`);
    if (document.activeElement !== hexInput) hexInput.value = selected;
    for (const button of swatchList.children) button.setAttribute('aria-pressed', String(button.title === selected));
  };

  const settle = value => {
    if (settled) return;
    settled = true;
    if (dialog.open) dialog.close();
    resolveResult(value);
  };

  const selectSurfacePoint = event => {
    const rect = surface.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    color.s = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    color.v = 1 - clamp((event.clientY - rect.top) / rect.height, 0, 1);
    render();
  };

  hueInput.oninput = () => { color.h = Number(hueInput.value); render(); };
  hexInput.oninput = () => {
    const value = hexInput.value.trim();
    if (!isHexColor(value)) return;
    Object.assign(color, rgbToHsv(hexToRgb(normalizeHex(value))));
    render();
  };
  hexInput.onchange = () => {
    if (!isHexColor(hexInput.value)) { hexInput.value = hex(); return; }
    Object.assign(color, rgbToHsv(hexToRgb(normalizeHex(hexInput.value))));
    render();
  };

  surface.onpointerdown = event => {
    if (event.button !== 0) return;
    pointerId = event.pointerId;
    surface.setPointerCapture(pointerId);
    selectSurfacePoint(event);
  };
  surface.onpointermove = event => { if (event.pointerId === pointerId) selectSurfacePoint(event); };
  const endPointer = event => { if (event.pointerId === pointerId) pointerId = null; };
  surface.onpointerup = endPointer;
  surface.onpointercancel = endPointer;
  surface.onkeydown = event => {
    const amount = event.shiftKey ? .1 : .01;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    if (event.key === 'Home') color.s = 0;
    else if (event.key === 'End') color.s = 1;
    else if (event.key === 'ArrowLeft') color.s = clamp(color.s - amount, 0, 1);
    else if (event.key === 'ArrowRight') color.s = clamp(color.s + amount, 0, 1);
    else if (event.key === 'ArrowUp') color.v = clamp(color.v + amount, 0, 1);
    else color.v = clamp(color.v - amount, 0, 1);
    render();
  };

  dialog.querySelector('#custom-color-reset').onclick = () => { Object.assign(color, { h: 0, s: 0, v: 1 }); render(); };
  dialog.querySelector('#custom-color-save').onclick = () => {
    const selected = hex();
    if (savedColors.includes(selected)) return;
    customColors = [selected, ...customColors].slice(0, MAX_SAVED_COLORS);
    savedColors = [...DEFAULT_COLORS, ...customColors];
    try { localStorage.setItem(SAVED_COLORS_KEY, JSON.stringify(customColors)); } catch { /* Saving is optional when storage is unavailable. */ }
    renderSwatches();
    render();
  };
  dialog.querySelector('#custom-color-cancel').onclick = () => settle(null);
  dialog.querySelector('#custom-color-apply').onclick = () => settle(hex());
  dialog.oncancel = event => { event.preventDefault(); settle(null); };
  dialog.onclick = event => { if (event.target === dialog) settle(null); };

  renderSwatches();
  dialog.showModal();
  render();
  return promise;
}
