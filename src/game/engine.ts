import {
  OpenUICanvasRenderer,
  arcadeAudio,
  generateArcadeSystemPrompt,
  type ActionEvent,
  type EncounterId,
  type JevDecisionResult,
  type OpenUIError,
  type ParseResult,
  type Rect,
  type ThemeId,
} from '../renderer/index.ts';
import {
  PLAYGROUND_PRESETS,
  REPLAY_SCENES,
  getReplayForAction,
} from './replays.ts';
import { drawSprite } from './sprites.ts';
import {
  WORLD_H,
  WORLD_W,
  createDungeonArena,
  drawDungeonArena,
  updateDungeonArena,
  type DungeonArenaState,
  type EncounterKind,
} from './tilemap.ts';

export interface EngineCallbacks {
  onEncounterChange?: (encounter: EncounterId) => void;
  onJevUpdate?: (jev: JevDecisionResult | null) => void;
  onStreamUpdate?: (code: string, isStreaming: boolean, parseResult: ParseResult | null, errors: OpenUIError[]) => void;
  onStatusChange?: (liveReady: boolean) => void;
  onNearbyChange?: (nearby: EncounterKind | null) => void;
  onActiveInputChange?: (active: { id: string; name: string; value: string } | null) => void;
}

interface JevQuestionSpec {
  type: 'choice' | 'score' | 'noul';
  instructions: string;
  criteria?: Record<string, string>;
  levels?: string[];
}

function buildJevQuestions(encounter: EncounterKind): Record<string, JevQuestionSpec> {
  switch (encounter) {
    case 'merchant':
      return {
        mood: {
          type: 'choice',
          instructions: 'Classify the goblin merchant mood toward this buyer.',
          criteria: {
            generous: 'Player offered fair gold or has high guild reputation',
            suspicious: 'Player is pushing hard on haggling or low on gold',
            impatient: 'Repeated lowball bids or wasting time',
          },
        },
        trust: {
          type: 'score',
          instructions: 'Rate merchant trust in the player from 0 (hostile) to 3 (VIP).',
          levels: ['hostile', 'guarded', 'friendly', 'vip'],
        },
        discount_ok: {
          type: 'noul',
          instructions: 'Should the goblin grant a discount on this turn?',
        },
      };
    case 'dragon':
      return {
        tactic: {
          type: 'choice',
          instructions: 'Choose the Glitch Dragon next combat tactic.',
          criteria: {
            breath: 'Unleash corrupted fire breath when shield is low',
            parry: 'Brace and reflect melee strikes',
            enrage: 'Aggressive multi-hit phase below half HP',
          },
        },
        counter_risk: {
          type: 'score',
          instructions: 'Rate immediate counter-attack danger to the hero.',
          levels: ['minimal', 'moderate', 'high', 'lethal'],
        },
        shield_break: {
          type: 'noul',
          instructions: 'Is the Glitch Dragon data shield about to shatter?',
        },
      };
    case 'oracle':
      return {
        omen: {
          type: 'choice',
          instructions: 'Select the omen revealed in the scrying pool.',
          criteria: {
            flame: 'Fire pierces the Glitch Dragon armor',
            fortune: 'Hidden merchant stash nearby',
            caution: 'Danger lurks if the hero rushes unprepared',
          },
        },
        fate: {
          type: 'score',
          instructions: 'Rate how favorable the hero fate alignment is.',
          levels: ['cursed', 'uncertain', 'favored', 'blessed'],
        },
        ready_for_boss: {
          type: 'noul',
          instructions: 'Is the hero ready to challenge the Glitch Dragon now?',
        },
      };
  }
}

export class ArcadeEngine {
  readonly arena: DungeonArenaState = createDungeonArena();
  readonly renderer: OpenUICanvasRenderer;

  private callbacks: EngineCallbacks;
  private activeEncounter: EncounterId = 'explore';
  private nearbyEncounter: EncounterKind | null = null;
  private liveAvailable = false;
  private forceReplay = false;
  private keysDown = new Set<string>();
  private virtualDir = { dx: 0, dy: 0 };
  private walkTarget: { x: number; y: number } | null = null;
  private touchMode = false;
  private replayTimer: number | null = null;
  private streamAbort: AbortController | null = null;
  private lastTickMs = 0;
  private tokenBlipCount = 0;
  private latestErrors: OpenUIError[] = [];

  readonly hero = {
    hp: 92,
    maxHp: 100,
    mp: 48,
    maxMp: 60,
    gold: 145,
    dragonHp: 4800,
    dragonMaxHp: 4800,
    dragonShield: 1200,
    dragonMaxShield: 1500,
  };

  constructor(callbacks: EngineCallbacks = {}) {
    this.callbacks = callbacks;
    this.renderer = new OpenUICanvasRenderer({
      theme: 'rpg16',
      crt: true,
      onAction: (ev) => this.handleRendererAction(ev),
      onError: (errs) => {
        this.latestErrors = errs;
      },
      onActiveInputChange: (active) => {
        this.callbacks.onActiveInputChange?.(active);
      },
      onAudioEvent: (kind) => {
        if (kind === 'blip') {
          this.tokenBlipCount += 1;
          arcadeAudio.playTokenBlip(this.tokenBlipCount);
        } else if (kind === 'hover') {
          arcadeAudio.playHover();
        } else if (kind === 'click') {
          arcadeAudio.playClick();
        } else if (kind === 'confirm') {
          arcadeAudio.playConfirm();
        }
      },
    });
  }

  async checkServerStatus(): Promise<boolean> {
    try {
      const res = await fetch('/api/status');
      if (!res.ok) throw new Error('status unavailable');
      const data = (await res.json()) as { liveReady?: boolean };
      this.liveAvailable = Boolean(data.liveReady);
    } catch {
      this.liveAvailable = false;
    }
    this.callbacks.onStatusChange?.(this.liveAvailable && !this.forceReplay);
    return this.liveAvailable;
  }

  setForceReplay(force: boolean): void {
    this.forceReplay = force;
    this.callbacks.onStatusChange?.(this.liveAvailable && !this.forceReplay);
  }

  isForceReplay(): boolean {
    return this.forceReplay;
  }

  isLiveMode(): boolean {
    return this.liveAvailable && !this.forceReplay;
  }

  getActiveEncounter(): EncounterId {
    return this.activeEncounter;
  }

  getNearbyEncounter(): EncounterKind | null {
    return this.nearbyEncounter;
  }

  setTouchMode(enabled: boolean): void {
    this.touchMode = enabled;
  }

  setVirtualDirection(dx: number, dy: number): void {
    this.virtualDir.dx = dx;
    this.virtualDir.dy = dy;
    if (dx !== 0 || dy !== 0) {
      this.walkTarget = null;
    }
  }

  engageNearby(): boolean {
    if (this.activeEncounter !== 'explore' || !this.nearbyEncounter) return false;
    void this.enterEncounter(this.nearbyEncounter);
    return true;
  }

  setTheme(theme: ThemeId): void {
    this.renderer.setTheme(theme);
  }

  setCRT(enabled: boolean): void {
    this.renderer.setCRT(enabled);
  }

  setMuted(muted: boolean): void {
    arcadeAudio.setMuted(muted);
  }

  isMuted(): boolean {
    return arcadeAudio.isMuted();
  }

  setKeyState(key: string, down: boolean): void {
    const k = key.toLowerCase();
    if (down) {
      this.keysDown.add(k);
    } else {
      this.keysDown.delete(k);
    }
  }

  handleCanvasKeyDown(key: string): boolean {
    if (this.activeEncounter === 'explore') {
      if ((key === 'e' || key === 'E' || key === ' ') && this.nearbyEncounter) {
        void this.enterEncounter(this.nearbyEncounter);
        return true;
      }
      return false;
    }

    if (key === 'Escape' && !this.renderer.inputState.activeInputId) {
      this.enterExplore();
      return true;
    }
    return this.renderer.handleKeyDown(key);
  }

  handleCanvasPointerMove(x: number, y: number, viewport: Rect): void {
    if (this.activeEncounter === 'explore') return;
    const panel = this.getOverlayViewport(viewport);
    if (x >= panel.x && x <= panel.x + panel.w && y >= panel.y && y <= panel.y + panel.h) {
      this.renderer.handlePointerMove(x, y);
    }
  }

  handleCanvasPointerDown(x: number, y: number, viewport: Rect): void {
    if (this.activeEncounter === 'explore') {
      const worldX = (x / Math.max(1, viewport.w)) * WORLD_W;
      const worldY = (y / Math.max(1, viewport.h)) * WORLD_H;
      for (const ent of this.arena.entities) {
        if (Math.hypot(ent.x - worldX, ent.y - 12 - worldY) < 34) {
          this.walkTarget = null;
          void this.enterEncounter(ent.encounter);
          return;
        }
      }
      this.walkTarget = { x: worldX, y: worldY };
      return;
    }

    const panel = this.getOverlayViewport(viewport);
    if (x >= panel.x && x <= panel.x + panel.w && y >= panel.y && y <= panel.y + panel.h) {
      this.renderer.handlePointerDown(x, y);
    }
  }

  handleCanvasWheel(deltaY: number): void {
    if (this.activeEncounter === 'explore') return;
    this.renderer.handleWheel(deltaY);
  }

  enterExplore(): void {
    this.cancelStreaming();
    this.walkTarget = null;
    this.activeEncounter = 'explore';
    this.callbacks.onEncounterChange?.('explore');
    this.callbacks.onJevUpdate?.(null);
    this.callbacks.onStreamUpdate?.('', false, null, []);
    arcadeAudio.playClick();
  }

  async enterEncounter(encounter: EncounterId, actionVerb = 'init', actionDetail = ''): Promise<void> {
    if (encounter === 'explore') {
      this.enterExplore();
      return;
    }
    this.cancelStreaming();
    this.activeEncounter = encounter;
    this.callbacks.onEncounterChange?.(encounter);
    arcadeAudio.playConfirm();

    if (encounter === 'playground') {
      const preset = PLAYGROUND_PRESETS[0];
      this.callbacks.onJevUpdate?.(null);
      this.streamStaticOpenUI(preset.openui);
      return;
    }

    // Move hero near the selected NPC for visual continuity when returning to dungeon
    const ent = this.arena.entities.find((e) => e.encounter === encounter);
    if (ent) {
      this.arena.px = ent.x;
      this.arena.py = Math.min(WORLD_H - 28, ent.y + 24);
    }

    if (this.liveAvailable && !this.forceReplay) {
      const ok = await this.runLiveEncounter(encounter, actionVerb, actionDetail);
      if (ok) return;
      // If cancelled because the user navigated away, do not overwrite with a replay
      if (this.activeEncounter !== encounter) return;
    }

    const scene =
      actionVerb === 'init'
        ? REPLAY_SCENES[`${encounter}:init`]
        : getReplayForAction(encounter, actionVerb);
    this.callbacks.onJevUpdate?.(scene.jev);
    this.streamStaticOpenUI(scene.openui);
  }

  streamStaticOpenUI(source: string, instant = false): void {
    this.cancelStreaming();
    this.renderer.reset();

    if (instant) {
      const res = this.renderer.setSource(source, true);
      this.callbacks.onStreamUpdate?.(source, false, res, this.latestErrors);
      return;
    }

    let cursor = 0;
    const chunkSize = 18;
    this.callbacks.onStreamUpdate?.('', true, null, []);

    this.replayTimer = window.setInterval(() => {
      const nextCursor = Math.min(source.length, cursor + chunkSize);
      const chunk = source.slice(cursor, nextCursor);
      cursor = nextCursor;
      const done = cursor >= source.length;
      const res = this.renderer.appendChunk(chunk, done);
      this.callbacks.onStreamUpdate?.(this.renderer.getSource(), !done, res, this.latestErrors);
      if (done && this.replayTimer !== null) {
        window.clearInterval(this.replayTimer);
        this.replayTimer = null;
      }
    }, 24);
  }

  private stripCodeFences(raw: string): string {
    return raw
      .replace(/^```[a-zA-Z0-9_-]*\s*\r?\n/, '')
      .replace(/\r?\n```\s*$/, '');
  }

  private async runLiveEncounter(
    encounter: EncounterKind,
    actionVerb: string,
    actionDetail: string,
  ): Promise<boolean> {
    const controller = new AbortController();
    this.streamAbort = controller;
    this.renderer.reset();
    this.renderer.setLoadingMessage('JEV SYSTEM-1 DECIDING');
    this.callbacks.onStreamUpdate?.('', true, null, []);

    const stateSnapshot = {
      encounter,
      actionVerb,
      actionDetail,
      hero: { hp: this.hero.hp, maxHp: this.hero.maxHp, mp: this.hero.mp, gold: this.hero.gold },
      dragon: { hp: this.hero.dragonHp, shield: this.hero.dragonShield },
      formValues: this.renderer.getFormValues(),
    };

    let jevResult: JevDecisionResult | null = null;
    try {
      const jevRes = await fetch('/api/jev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          state: stateSnapshot,
          questions: buildJevQuestions(encounter),
        }),
      });
      if (!jevRes.ok) throw new Error(`Jev HTTP ${jevRes.status}`);
      const jevData = (await jevRes.json()) as {
        model: string;
        latencyMs: number;
        answers: JevDecisionResult['answers'];
      };
      jevResult = {
        model: jevData.model,
        latencyMs: jevData.latencyMs,
        mode: 'live',
        summary: `Jev System-1 evaluated ${Object.keys(jevData.answers).length} typed questions in ${jevData.latencyMs}ms.`,
        answers: jevData.answers,
      };
      this.callbacks.onJevUpdate?.(jevResult);
      this.renderer.setLoadingMessage(`JEV ${jevResult.latencyMs}MS • STREAMING UI`);
    } catch (err) {
      if (this.streamAbort !== controller) return true;
      console.warn('Live Jev call failed, falling back to replay:', err);
      return false;
    }

    let gotFirstToken = false;
    let timedOutTTFT = false;
    const ttftTimer = window.setTimeout(() => {
      if (!gotFirstToken) {
        timedOutTTFT = true;
        controller.abort();
      }
    }, 5000);

    try {
      const streamRes = await fetch('/api/openui/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemPrompt: generateArcadeSystemPrompt(),
          userPrompt: [
            `Encounter: ${encounter}`,
            `Player action: ${actionVerb} ${actionDetail}`.trim(),
            `Game State: ${JSON.stringify(stateSnapshot)}`,
            `Jev System-1 Decision Telemetry: ${JSON.stringify(jevResult.answers)}`,
            'Stream a rich OpenUI Lang RPG screen reflecting the Jev decisions, stats, charts/gauges, and @GameAction buttons.',
          ].join('\n'),
        }),
      });
      if (!streamRes.ok || !streamRes.body) throw new Error(`OpenUI stream HTTP ${streamRes.status}`);

      const reader = streamRes.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let rawAccum = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, idx);
          buf = buf.slice(idx + 2);
          const dataLine = block
            .split('\n')
            .find((l) => l.startsWith('data:'))
            ?.slice(5)
            .trim();
          if (!dataLine) continue;
          if (block.includes('event: done')) {
            window.clearTimeout(ttftTimer);
            const cleaned = this.stripCodeFences(rawAccum);
            const finalRes = this.renderer.setSource(cleaned, true);
            this.callbacks.onStreamUpdate?.(cleaned, false, finalRes, this.latestErrors);
            return Boolean(finalRes.root);
          }
          try {
            const payload = JSON.parse(dataLine) as { token?: string };
            if (payload.token) {
              if (!gotFirstToken) {
                gotFirstToken = true;
                window.clearTimeout(ttftTimer);
              }
              rawAccum += payload.token;
              const cleaned = this.stripCodeFences(rawAccum);
              const res = this.renderer.setSource(cleaned, false);
              this.callbacks.onStreamUpdate?.(cleaned, true, res, this.latestErrors);
            }
          } catch {
            // ignore keepalive
          }
        }
      }
      window.clearTimeout(ttftTimer);
      const cleaned = this.stripCodeFences(rawAccum);
      const finalRes = this.renderer.setSource(cleaned, true);
      this.callbacks.onStreamUpdate?.(cleaned, false, finalRes, this.latestErrors);
      return Boolean(finalRes.root);
    } catch (err) {
      window.clearTimeout(ttftTimer);
      if (this.streamAbort !== controller && !timedOutTTFT) return true;
      console.warn(
        timedOutTTFT
          ? 'OpenUI stream TTFT exceeded 5s, falling back to replay'
          : 'Live OpenUI stream failed, falling back to replay:',
        err,
      );
      return false;
    }
  }

  private handleRendererAction(event: ActionEvent): void {
    const verb = String(event.params?.verb || event.humanFriendlyMessage || '').toLowerCase();
    const target = String(event.params?.target || '');
    const payload = String(event.params?.payload || '');

    if (verb === 'leave' || verb === 'flee') {
      this.enterExplore();
      return;
    }

    if (verb === 'buy' || verb === 'purchase') {
      const cost = Number(payload) || 30;
      if (this.hero.gold >= cost) {
        this.hero.gold -= cost;
        this.hero.hp = Math.min(this.hero.maxHp, this.hero.hp + 25);
        arcadeAudio.playCoin();
      }
    } else if (verb === 'strike' || verb === 'attack' || verb === 'hit') {
      this.hero.dragonHp = Math.max(0, this.hero.dragonHp - 642);
      this.hero.dragonShield = Math.max(0, this.hero.dragonShield - 300);
      arcadeAudio.playHit();
      if (this.hero.dragonHp === 0) {
        arcadeAudio.playFanfare();
      }
    } else if (verb === 'accept') {
      arcadeAudio.playFanfare();
    }

    if (this.activeEncounter === 'merchant' || this.activeEncounter === 'dragon' || this.activeEncounter === 'oracle') {
      void this.enterEncounter(this.activeEncounter, verb, `${target} ${payload}`.trim());
    }
  }

  private cancelStreaming(): void {
    if (this.replayTimer !== null) {
      window.clearInterval(this.replayTimer);
      this.replayTimer = null;
    }
    if (this.streamAbort) {
      this.streamAbort.abort();
      this.streamAbort = null;
    }
  }

  getOverlayViewport(viewport: Rect): Rect {
    const narrow = viewport.w < 540;
    const marginX = narrow ? 8 : Math.max(18, Math.round(viewport.w * 0.05));
    const marginY = narrow ? 10 : Math.max(18, Math.round(viewport.h * 0.06));
    const maxW = Math.min(760, viewport.w - marginX * 2);
    return {
      x: Math.round(viewport.x + (viewport.w - maxW) / 2),
      y: Math.round(viewport.y + marginY),
      w: Math.max(240, maxW),
      h: Math.max(200, viewport.h - marginY * 2),
    };
  }

  tickAndRender(ctx: CanvasRenderingContext2D, viewport: Rect, nowMs: number): void {
    const dtSec = this.lastTickMs > 0 ? Math.min(0.05, (nowMs - this.lastTickMs) / 1000) : 0.016;
    this.lastTickMs = nowMs;

    if (this.activeEncounter === 'explore') {
      let dx = this.virtualDir.dx;
      let dy = this.virtualDir.dy;
      if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) dx -= 1;
      if (this.keysDown.has('d') || this.keysDown.has('arrowright')) dx += 1;
      if (this.keysDown.has('w') || this.keysDown.has('arrowup')) dy -= 1;
      if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) dy += 1;

      if (dx !== 0 || dy !== 0) {
        this.walkTarget = null;
      } else if (this.walkTarget) {
        const wdx = this.walkTarget.x - this.arena.px;
        const wdy = this.walkTarget.y - this.arena.py;
        const dist = Math.hypot(wdx, wdy);
        if (dist <= 6) {
          this.walkTarget = null;
        } else {
          dx = wdx / dist;
          dy = wdy / dist;
        }
      }

      const prevNearby = this.nearbyEncounter;
      const res = updateDungeonArena(this.arena, dtSec, { dx, dy });
      this.nearbyEncounter = res.nearbyEncounter;
      if (this.nearbyEncounter !== prevNearby) {
        this.callbacks.onNearbyChange?.(this.nearbyEncounter);
      }
    } else {
      updateDungeonArena(this.arena, dtSec, { dx: 0, dy: 0 });
      this.renderer.pollGamepad(nowMs);
    }

    const theme = this.renderer.getTheme();
    drawDungeonArena(ctx, viewport, this.arena, theme, nowMs, this.touchMode);

    if (this.activeEncounter === 'explore' && this.walkTarget) {
      const tx = Math.round((this.walkTarget.x / WORLD_W) * viewport.w);
      const ty = Math.round((this.walkTarget.y / WORLD_H) * viewport.h);
      const pulse = 6 + Math.sin(nowMs / 140) * 2;
      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(tx - pulse, ty - pulse, pulse * 2, pulse * 2);
      ctx.restore();
    }

    // Compact Canvas-native Hero HUD strip at top-left
    const compactHud = viewport.w < 460;
    const hudX = compactHud ? 8 : 12;
    const hudY = compactHud ? 8 : 12;
    const hudW = compactHud ? 196 : 232;
    const hudH = compactHud ? 28 : 34;
    ctx.save();
    ctx.fillStyle = 'rgba(8, 10, 20, 0.84)';
    ctx.fillRect(hudX, hudY, hudW, hudH);
    ctx.strokeStyle = theme.borderInner;
    ctx.lineWidth = 2;
    ctx.strokeRect(hudX, hudY, hudW, hudH);
    drawSprite(ctx, 'heart', hudX + 6, hudY + (compactHud ? 4 : 5), compactHud ? 1.25 : 1.5, 0, false);
    ctx.font = `${compactHud ? 8 : 9}px ${theme.fontFamily}`;
    ctx.fillStyle = theme.text;
    ctx.textBaseline = 'top';
    ctx.fillText(`HP ${this.hero.hp}/${this.hero.maxHp}`, hudX + (compactHud ? 30 : 34), hudY + (compactHud ? 10 : 11));
    drawSprite(
      ctx,
      'coin',
      hudX + (compactHud ? 116 : 128),
      hudY + (compactHud ? 4 : 5),
      compactHud ? 1.25 : 1.5,
      Math.floor(nowMs / 300) % 2 === 0 ? 0 : 1,
      false,
    );
    ctx.fillStyle = theme.accent;
    ctx.fillText(`${this.hero.gold}g`, hudX + (compactHud ? 140 : 156), hudY + (compactHud ? 10 : 11));
    ctx.restore();

    if (this.activeEncounter !== 'explore') {
      ctx.save();
      ctx.fillStyle = 'rgba(5, 7, 16, 0.68)';
      ctx.fillRect(viewport.x, viewport.y, viewport.w, viewport.h);
      ctx.restore();

      const overlay = this.getOverlayViewport(viewport);
      this.renderer.render(ctx, overlay, nowMs);

      // Draw animated encounter sprite portrait on the top-right corner of the overlay
      const spriteId =
        this.activeEncounter === 'merchant'
          ? 'goblin'
          : this.activeEncounter === 'dragon'
            ? 'dragon'
            : this.activeEncounter === 'oracle'
              ? 'oracle'
              : 'hero';
      const frame: 0 | 1 = Math.floor(nowMs / 280) % 2 === 0 ? 0 : 1;
      const scale = spriteId === 'dragon' ? 1.5 : 2;
      const px = overlay.x + overlay.w - (spriteId === 'dragon' ? 68 : 48);
      const py = overlay.y - 10;
      drawSprite(ctx, spriteId, px, py, scale, frame, false);
    }
  }
}
