import './styles.css';
import { ArcadeEngine } from './game/engine.ts';
import { PLAYGROUND_PRESETS } from './game/replays.ts';
import type { EncounterId, JevDecisionResult, OpenUIError, ParseResult, ThemeId } from './renderer/index.ts';

const canvas = document.getElementById('arcade-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;

const encounterNav = document.getElementById('encounter-nav') as HTMLElement;
const themeSelect = document.getElementById('theme-select') as HTMLSelectElement;
const crtToggle = document.getElementById('crt-toggle') as HTMLButtonElement;
const audioToggle = document.getElementById('audio-toggle') as HTMLButtonElement;
const inspectorToggle = document.getElementById('inspector-toggle') as HTMLButtonElement;
const inspectorEl = document.getElementById('inspector') as HTMLElement;
const modePill = document.getElementById('mode-pill') as HTMLElement;

const jevLatencyEl = document.getElementById('jev-latency') as HTMLElement;
const jevSummaryEl = document.getElementById('jev-summary') as HTMLElement;
const jevTelemetryEl = document.getElementById('jev-telemetry') as HTMLElement;
const parseBadgeEl = document.getElementById('parse-badge') as HTMLElement;
const streamCodeEl = document.getElementById('openui-stream-code') as HTMLElement;

const playgroundPanel = document.getElementById('playground-panel') as HTMLElement;
const playgroundPreset = document.getElementById('playground-preset') as HTMLSelectElement;
const playgroundInput = document.getElementById('playground-input') as HTMLTextAreaElement;
const playgroundStreamBtn = document.getElementById('playground-stream-btn') as HTMLButtonElement;
const playgroundInstantBtn = document.getElementById('playground-instant-btn') as HTMLButtonElement;

let logicalWidth = 800;
let logicalHeight = 600;

function resizeCanvas(): void {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  logicalWidth = Math.max(320, Math.floor(rect.width));
  logicalHeight = Math.max(240, Math.floor(rect.height));
  canvas.width = Math.floor(logicalWidth * dpr);
  canvas.height = Math.floor(logicalHeight * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = false;
}

function renderJevTelemetry(jev: JevDecisionResult | null): void {
  if (!jev) {
    jevLatencyEl.textContent = '-- ms';
    jevSummaryEl.textContent =
      'Walk up to an NPC or pick an encounter to trigger Jev System-1 structured decisions.';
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
      headline = `${qid} (noul): ${pct}%`;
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

const engine = new ArcadeEngine({
  onEncounterChange(encounter) {
    for (const btn of encounterNav.querySelectorAll<HTMLButtonElement>('.nav-btn')) {
      btn.classList.toggle('active', btn.dataset.encounter === encounter);
    }
    playgroundPanel.classList.toggle('hidden', encounter !== 'playground');
  },
  onJevUpdate: renderJevTelemetry,
  onStreamUpdate: renderStreamStatus,
  onStatusChange(liveReady) {
    modePill.textContent = liveReady ? 'LIVE OPENROUTER' : 'REPLAY MODE';
    modePill.className = `mode-pill ${liveReady ? 'live' : 'replay'}`;
  },
});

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
  if (engine.getActiveEncounter() !== 'playground') {
    void engine.enterEncounter('playground');
  }
  engine.streamStaticOpenUI(playgroundInput.value, false);
});

playgroundInstantBtn.addEventListener('click', () => {
  if (engine.getActiveEncounter() !== 'playground') {
    void engine.enterEncounter('playground');
  }
  engine.streamStaticOpenUI(playgroundInput.value, true);
});

encounterNav.addEventListener('click', (e) => {
  const target = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-encounter]');
  if (!target?.dataset.encounter) return;
  const enc = target.dataset.encounter as EncounterId;
  void engine.enterEncounter(enc);
  canvas.focus();
});

themeSelect.addEventListener('change', () => {
  engine.setTheme(themeSelect.value as ThemeId);
  canvas.focus();
});

crtToggle.addEventListener('click', () => {
  const next = !engine.renderer.isCRT();
  engine.setCRT(next);
  crtToggle.classList.toggle('active', next);
  canvas.focus();
});

audioToggle.addEventListener('click', () => {
  const nextMuted = !engine.isMuted();
  engine.setMuted(nextMuted);
  audioToggle.textContent = nextMuted ? 'SFX OFF' : 'SFX ON';
  audioToggle.classList.toggle('active', !nextMuted);
  canvas.focus();
});

inspectorToggle.addEventListener('click', () => {
  const hidden = inspectorEl.classList.toggle('hidden');
  inspectorToggle.classList.toggle('active', !hidden);
  resizeCanvas();
});

function canvasCoords(ev: PointerEvent | MouseEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
}

canvas.addEventListener('mousemove', (ev) => {
  const { x, y } = canvasCoords(ev);
  engine.handleCanvasPointerMove(x, y, { x: 0, y: 0, w: logicalWidth, h: logicalHeight });
});

canvas.addEventListener('mousedown', (ev) => {
  canvas.focus();
  const { x, y } = canvasCoords(ev);
  engine.handleCanvasPointerDown(x, y, { x: 0, y: 0, w: logicalWidth, h: logicalHeight });
});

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
  if (activeEl === playgroundInput || activeEl === themeSelect || activeEl === playgroundPreset) {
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
window.setInterval(() => void engine.checkServerStatus(), 8000);

function frame(nowMs: number): void {
  engine.tickAndRender(ctx, { x: 0, y: 0, w: logicalWidth, h: logicalHeight }, nowMs);
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
