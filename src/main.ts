import './styles.css';
import { ArcadeEngine } from './game/engine.ts';
import { computeJoystickVector } from './game/joystick.ts';
import { PLAYGROUND_PRESETS } from './game/replays.ts';
import {
  arcadeAudio,
  type EncounterId,
  type JevDecisionResult,
  type OpenUIError,
  type ParseResult,
  type ThemeId,
} from './renderer/index.ts';

const canvas = document.getElementById('arcade-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const encounterNav = document.getElementById('encounter-nav') as HTMLElement;
const newRunBtn = document.getElementById('new-run-btn') as HTMLButtonElement;
const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
const crtToggle = document.getElementById('crt-toggle') as HTMLButtonElement;
const audioToggle = document.getElementById('audio-toggle') as HTMLButtonElement;
const inspectorToggle = document.getElementById('inspector-toggle') as HTMLButtonElement;
const settingsToggle = document.getElementById('settings-toggle') as HTMLButtonElement | null;
const settingsControls = document.getElementById('settings-controls') as HTMLElement | null;
const inspectorEl = document.getElementById('inspector') as HTMLElement;
const modePill = document.getElementById('mode-pill') as HTMLElement;
const stageHintEl = document.getElementById('stage-hint') as HTMLElement;

const touchControlsEl = document.getElementById('touch-controls') as HTMLElement;
const touchJoystickEl = document.getElementById('touch-joystick') as HTMLElement;
const joystickKnobEl = document.getElementById('joystick-knob') as HTMLElement;
const touchEngageBtn = document.getElementById('touch-engage-btn') as HTMLButtonElement;
const mobileCanvasInput = document.getElementById('mobile-canvas-input') as HTMLInputElement;

const jevLatencyEl = document.getElementById('jev-latency') as HTMLElement;
const jevSummaryEl = document.getElementById('jev-summary') as HTMLElement;
const jevTelemetryEl = document.getElementById('jev-telemetry') as HTMLElement;
const parseBadgeEl = document.getElementById('parse-badge') as HTMLElement;
const streamCodeEl = document.getElementById('openui-stream-code') as HTMLElement;

const playgroundPanel = document.getElementById('playground-panel') as HTMLElement;
const streamSectionEl = document.querySelector('.stream-section') as HTMLElement | null;
const playgroundPreset = document.getElementById('playground-preset') as HTMLSelectElement;
const playgroundInput = document.getElementById('playground-input') as HTMLTextAreaElement;
const playgroundStreamBtn = document.getElementById('playground-stream-btn') as HTMLButtonElement;
const playgroundInstantBtn = document.getElementById('playground-instant-btn') as HTMLButtonElement;

const isTouchDevice =
  window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
const isNarrowMobile = window.matchMedia('(max-width: 768px)').matches;

let logicalWidth = 800;
let logicalHeight = 600;

function resizeCanvas(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  logicalWidth = Math.max(280, Math.floor(rect.width));
  logicalHeight = Math.max(200, Math.floor(rect.height));
  canvas.width = Math.floor(logicalWidth * dpr);
  canvas.height = Math.floor(logicalHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function renderJevTelemetry(jev: JevDecisionResult | null): void {
  if (!jev) {
    jevLatencyEl.textContent = '-- ms';
    jevSummaryEl.textContent =
      'Tap cards or slots in PLAY to watch Jev System-1 adapt to your build.';
    jevTelemetryEl.innerHTML = '';
    return;
  }

  jevLatencyEl.textContent = `${jev.latencyMs} ms • ${jev.mode.toUpperCase()}`;
  jevSummaryEl.textContent = jev.summary;
  jevTelemetryEl.innerHTML = '';

  for (const [qid, ans] of Object.entries(jev.answers)) {
    const row = document.createElement('div');
    row.className = 'jev-row';

    let headline = '';
    let pct = 50;
    if (ans.type === 'choice') {
      const conf = ans.confidence ?? 0;
      pct = Math.round(conf * 100);
      headline = `${qid} (choice): ${ans.choice ?? '-'} (${pct}%)`;
    } else if (ans.type === 'score') {
      const rawScore = ans.score ?? 0;
      const norm = rawScore <= 1 ? rawScore : rawScore / 3;
      pct = Math.round(Math.max(0, Math.min(1, norm)) * 100);
      headline = `${qid} (score): ${rawScore.toFixed(2)}`;
    } else {
      const p = ans.noul ?? 0;
      pct = Math.round(p * 100);
      headline = `${qid} (odds): ${pct}%`;
    }

    const head = document.createElement('div');
    head.className = 'jev-row-head';
    head.textContent = headline;

    const track = document.createElement('div');
    track.className = 'jev-bar-track';

    const fill = document.createElement('div');
    fill.className = 'jev-bar-fill';
    fill.style.width = `${Math.max(4, Math.min(100, pct))}%`;

    track.appendChild(fill);
    row.appendChild(head);
    row.appendChild(track);
    jevTelemetryEl.appendChild(row);
  }
}

function renderStreamStatus(
  code: string,
  isStreaming: boolean,
  parseResult: ParseResult | null,
  errors: OpenUIError[],
): void {
  streamCodeEl.textContent = code || '// Streaming OpenUI Lang tokens appear here...';
  streamCodeEl.scrollTop = streamCodeEl.scrollHeight;

  if (isStreaming) {
    parseBadgeEl.textContent = 'STREAMING';
    parseBadgeEl.className = 'parse-badge streaming';
  } else if (errors.length > 0) {
    parseBadgeEl.textContent = `${errors.length} ERR`;
    parseBadgeEl.className = 'parse-badge err';
  } else if (parseResult?.root) {
    parseBadgeEl.textContent = `${parseResult.meta.statementCount} STMTS OK`;
    parseBadgeEl.className = 'parse-badge ok';
  } else {
    parseBadgeEl.textContent = 'READY';
    parseBadgeEl.className = 'parse-badge ok';
  }
}

function updateTouchControlsVisibility(encounter: EncounterId): void {
  const show = isTouchDevice && encounter === 'explore';
  touchControlsEl.classList.toggle('hidden', !show);
}

const engine = new ArcadeEngine({
  onEncounterChange(encounter) {
    for (const btn of encounterNav.querySelectorAll<HTMLButtonElement>('.nav-btn')) {
      btn.classList.toggle('active', btn.dataset.encounter === encounter);
    }
    playgroundPanel.classList.toggle('hidden', encounter !== 'playground');
    if (streamSectionEl) streamSectionEl.classList.toggle('hidden', encounter === 'playground');
    updateTouchControlsVisibility(encounter);
  },
  onNearbyChange(nearby) {
    if (!nearby) {
      touchEngageBtn.disabled = true;
      touchEngageBtn.classList.remove('ready');
      touchEngageBtn.textContent = 'ENGAGE';
      return;
    }
    touchEngageBtn.disabled = false;
    touchEngageBtn.classList.add('ready');
    touchEngageBtn.textContent =
      nearby === 'merchant'
        ? 'SHOP'
        : nearby === 'dragon'
          ? 'FIGHT'
          : nearby === 'chest'
            ? 'CHEST'
            : nearby === 'skull'
              ? 'SKULL'
              : 'ORACLE';
  },
  onActiveInputChange(active) {
    if (!active) {
      if (document.activeElement === mobileCanvasInput) {
        mobileCanvasInput.blur();
      }
      return;
    }
    if (isTouchDevice) {
      mobileCanvasInput.value = active.value;
      mobileCanvasInput.focus({ preventScroll: true });
    }
  },
  onJevUpdate: renderJevTelemetry,
  onStreamUpdate: renderStreamStatus,
  onStatusChange(liveReady) {
    modePill.textContent = liveReady ? 'LIVE OPENROUTER' : 'OFFLINE JEV';
    modePill.className = `mode-pill ${liveReady ? 'live' : 'replay'}`;
  },
});

engine.setTouchMode(isTouchDevice);
updateTouchControlsVisibility('explore');

if (isTouchDevice || isNarrowMobile) {
  stageHintEl.textContent =
    'Zero chatbox · Canvas 2D OpenUI Lang · Tap CODE for live stream';
}

if (isNarrowMobile) {
  inspectorEl.classList.add('hidden');
  inspectorToggle.classList.remove('active');
}

for (const preset of PLAYGROUND_PRESETS) {
  const opt = document.createElement('option');
  opt.value = preset.id;
  opt.textContent = preset.name;
  playgroundPreset.appendChild(opt);
}
if (PLAYGROUND_PRESETS[0]) {
  playgroundInput.value = PLAYGROUND_PRESETS[0].openui;
}

playgroundPreset.addEventListener('change', () => {
  const found = PLAYGROUND_PRESETS.find((p) => p.id === playgroundPreset.value);
  if (found) {
    playgroundInput.value = found.openui;
    engine.streamStaticOpenUI(found.openui, false);
  }
});

playgroundStreamBtn.addEventListener('click', () => {
  arcadeAudio.unlock();
  if (engine.getActiveEncounter() !== 'playground') {
    void engine.enterEncounter('playground');
  }
  engine.streamStaticOpenUI(playgroundInput.value, false);
});

playgroundInstantBtn.addEventListener('click', () => {
  arcadeAudio.unlock();
  if (engine.getActiveEncounter() !== 'playground') {
    void engine.enterEncounter('playground');
  }
  engine.streamStaticOpenUI(playgroundInput.value, true);
});

encounterNav.addEventListener('click', (e) => {
  arcadeAudio.unlock();
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!target) return;
  if (target === newRunBtn) {
    void engine.enterEncounter('run', 'new_run', 'reset');
    if (!isTouchDevice) canvas.focus();
    return;
  }
  if (!target.dataset.encounter) return;
  const enc = target.dataset.encounter as EncounterId;
  if (enc === engine.getActiveEncounter()) return;
  void engine.enterEncounter(enc);
  if (!isTouchDevice) canvas.focus();
});

modePill.addEventListener('click', () => {
  arcadeAudio.unlock();
  engine.setForceReplay(!engine.isForceReplay());
});

themeSelect.addEventListener('change', () => {
  engine.setTheme(themeSelect.value as ThemeId);
  if (!isTouchDevice) canvas.focus();
});

crtToggle.addEventListener('click', () => {
  arcadeAudio.unlock();
  const next = !engine.renderer.isCRT();
  engine.setCRT(next);
  crtToggle.classList.toggle('active', next);
  if (!isTouchDevice) canvas.focus();
});

audioToggle.addEventListener('click', () => {
  const nextMuted = !engine.isMuted();
  engine.setMuted(nextMuted);
  if (!nextMuted) arcadeAudio.unlock();
  audioToggle.textContent = nextMuted ? 'SFX OFF' : 'SFX ON';
  audioToggle.classList.toggle('active', !nextMuted);
  if (!isTouchDevice) canvas.focus();
});

inspectorToggle.addEventListener('click', () => {
  const hidden = inspectorEl.classList.toggle('hidden');
  inspectorToggle.classList.toggle('active', !hidden);
  resizeCanvas();
});

settingsToggle?.addEventListener('click', () => {
  if (!settingsControls) return;
  const open = settingsControls.classList.toggle('open');
  settingsToggle.classList.toggle('active', open);
  resizeCanvas();
});

// Wire hidden mobile input to active Canvas Input widget
mobileCanvasInput.addEventListener('input', () => {
  const active = engine.renderer.getActiveInputMeta();
  if (active) {
    engine.renderer.setInputValue(active.name, mobileCanvasInput.value);
  }
});

mobileCanvasInput.addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter' || ev.key === 'Escape') {
    ev.preventDefault();
    engine.renderer.blurActiveInput();
    mobileCanvasInput.blur();
  }
});

mobileCanvasInput.addEventListener('blur', () => {
  engine.renderer.blurActiveInput();
});

// Wire analog 360° touch Virtual Joystick and ENGAGE button
let joystickPointerId: number | null = null;

function updateJoystickFromPointer(ev: PointerEvent): void {
  const rect = touchJoystickEl.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const maxRadius = Math.max(20, rect.width / 2 - 22);
  const vec = computeJoystickVector(ev.clientX - cx, ev.clientY - cy, maxRadius);
  joystickKnobEl.style.transform = `translate3d(${vec.knobX.toFixed(1)}px, ${vec.knobY.toFixed(1)}px, 0)`;
  engine.setVirtualDirection(vec.dx, vec.dy);
}

function releaseJoystick(ev?: PointerEvent): void {
  if (ev && joystickPointerId !== ev.pointerId) return;
  joystickPointerId = null;
  touchJoystickEl.classList.remove('active');
  joystickKnobEl.style.transform = 'translate3d(0px, 0px, 0)';
  engine.setVirtualDirection(0, 0);
  if (ev) {
    try {
      if (touchJoystickEl.hasPointerCapture(ev.pointerId)) {
        touchJoystickEl.releasePointerCapture(ev.pointerId);
      }
    } catch (err) {
      console.debug('releasePointerCapture unsupported:', err);
    }
  }
}

touchJoystickEl.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  arcadeAudio.unlock();
  joystickPointerId = ev.pointerId;
  touchJoystickEl.classList.add('active');
  updateJoystickFromPointer(ev);
  try {
    touchJoystickEl.setPointerCapture(ev.pointerId);
  } catch (err) {
    console.debug('setPointerCapture unsupported:', err);
  }
});

touchJoystickEl.addEventListener('pointermove', (ev) => {
  if (joystickPointerId !== ev.pointerId) return;
  ev.preventDefault();
  updateJoystickFromPointer(ev);
});

touchJoystickEl.addEventListener('pointerup', (ev) => releaseJoystick(ev));
touchJoystickEl.addEventListener('pointercancel', (ev) => releaseJoystick(ev));

touchEngageBtn.addEventListener('pointerdown', (ev) => {
  ev.preventDefault();
  arcadeAudio.unlock();
  engine.engageNearby();
});

function canvasCoords(ev: PointerEvent | MouseEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
}

let activePointerId: number | null = null;
let pointerStartY = 0;
let pointerLastY = 0;
let isDraggingScroll = false;
let isDraggingSlider = false;

canvas.addEventListener('pointerdown', (ev) => {
  arcadeAudio.unlock();
  if (!isTouchDevice) canvas.focus();
  const { x, y } = canvasCoords(ev);
  activePointerId = ev.pointerId;
  pointerStartY = y;
  pointerLastY = y;
  isDraggingScroll = false;
  isDraggingSlider = false;

  if (engine.getActiveEncounter() !== 'explore') {
    const viewport = { x: 0, y: 0, w: logicalWidth, h: logicalHeight };
    const overlay = engine.getOverlayViewport(viewport);
    if (x >= overlay.x && x <= overlay.x + overlay.w && y >= overlay.y && y <= overlay.y + overlay.h) {
      if (engine.renderer.beginSliderDrag(x, y)) {
        isDraggingSlider = true;
      }
    }
  }

  try {
    canvas.setPointerCapture(ev.pointerId);
  } catch (err) {
    console.debug('setPointerCapture unsupported:', err);
  }
});

canvas.addEventListener('pointermove', (ev) => {
  const { x, y } = canvasCoords(ev);
  const viewport = { x: 0, y: 0, w: logicalWidth, h: logicalHeight };

  if (activePointerId === ev.pointerId) {
    if (isDraggingSlider) {
      engine.renderer.updateSliderDrag(x);
      return;
    }
    if (engine.getActiveEncounter() !== 'explore') {
      if (!isDraggingScroll && Math.abs(y - pointerStartY) > 8) {
        isDraggingScroll = true;
      }
      if (isDraggingScroll) {
        engine.renderer.scrollBy(pointerLastY - y);
        pointerLastY = y;
        return;
      }
    }
  }

  if (ev.pointerType === 'mouse') {
    engine.handleCanvasPointerMove(x, y, viewport);
  }
});

function endPointer(ev: PointerEvent): void {
  if (activePointerId !== ev.pointerId) return;
  const { x, y } = canvasCoords(ev);
  const viewport = { x: 0, y: 0, w: logicalWidth, h: logicalHeight };

  if (isDraggingSlider) {
    engine.renderer.endSliderDrag();
  } else if (!isDraggingScroll && ev.type === 'pointerup') {
    engine.handleCanvasPointerDown(x, y, viewport);
  }

  activePointerId = null;
  isDraggingScroll = false;
  isDraggingSlider = false;
  try {
    if (canvas.hasPointerCapture(ev.pointerId)) {
      canvas.releasePointerCapture(ev.pointerId);
    }
  } catch (err) {
    console.debug('releasePointerCapture unsupported:', err);
  }
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);

// Prevent iOS Safari bounce / double-tap zoom inside canvas
canvas.addEventListener(
  'touchstart',
  (ev) => {
    arcadeAudio.unlock();
    ev.preventDefault();
  },
  { passive: false },
);

canvas.addEventListener(
  'touchmove',
  (ev) => {
    ev.preventDefault();
  },
  { passive: false },
);

canvas.addEventListener(
  'wheel',
  (ev) => {
    ev.preventDefault();
    engine.handleCanvasWheel(ev.deltaY);
  },
  { passive: false },
);

window.addEventListener('keydown', (ev) => {
  const activeEl = document.activeElement;
  if (
    activeEl === playgroundInput ||
    activeEl === themeSelect ||
    activeEl === playgroundPreset ||
    activeEl === mobileCanvasInput
  ) {
    return;
  }
  engine.setKeyState(ev.key, true);
  const handled = engine.handleCanvasKeyDown(ev.key);
  if (handled || ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(ev.key)) {
    ev.preventDefault();
  }
});

window.addEventListener('keyup', (ev) => {
  engine.setKeyState(ev.key, false);
});

window.addEventListener('resize', resizeCanvas);
resizeCanvas();
void engine.checkServerStatus();
void engine.enterEncounter('run');
window.setInterval(() => void engine.checkServerStatus(), 8000);

function frame(nowMs: number): void {
  requestAnimationFrame(frame);
  try {
    engine.tickAndRender(ctx, { x: 0, y: 0, w: logicalWidth, h: logicalHeight }, nowMs);
  } catch (err) {
    console.error('Render frame error:', err);
  }
}

requestAnimationFrame(frame);
