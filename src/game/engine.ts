import {
  OpenUICanvasRenderer,
  arcadeAudio,
  drawFittedPixelText,
  generateArcadeSystemPrompt,
  wrapPixelText,
  type ActionEvent,
  type EncounterId,
  type JevDecisionResult,
  type JevQuestionAnswer,
  type OpenUIError,
  type ParseResult,
  type Rect,
  type ThemeId,
} from '../renderer/index.ts';
import {
  buildRecursiveJevPayload,
  getFateHudSummary,
  getOmenColor,
  ingestJevDecision,
  synthesizeOfflineJevAnswers,
} from './fateDirector.ts';
import {
  applyGambitAction,
  buildGambitJevPayload,
  buildGambitOpenUI,
  createInitialGambitRun,
  ingestGambitJevDecision,
  synthesizeOfflineGambitJev,
  type GambitRunState,
} from './gambitRun.ts';
import {
  applyGameAction,
  createInitialProgress,
  getAvailableActions,
  getQuestObjective,
  getShopPrices,
  type GameProgressState,
} from './progression.ts';
import {
  PLAYGROUND_PRESETS,
  buildDynamicScene,
} from './replays.ts';
import { drawSprite } from './sprites.ts';
import {
  WORLD_H,
  WORLD_W,
  createDungeonArena,
  drawDungeonArena,
  screenToWorld,
  updateDungeonArena,
  worldToScreen,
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

  readonly progress: GameProgressState = createInitialProgress();
  gambit: GambitRunState = createInitialGambitRun();
  private lastJevAnswers: Record<string, JevQuestionAnswer> | undefined;
  private pendingFeedback = '';
  private hasStreamedRunIntro = false;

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
      if (!res.ok) throw new Error(`status HTTP ${res.status}`);
      const data = (await res.json()) as { liveReady?: boolean };
      this.liveAvailable = Boolean(data.liveReady);
    } catch (err) {
      console.warn('API status check unavailable, using replay mode:', err);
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
      const worldPt = screenToWorld(x, y, viewport);
      const worldX = Math.max(16, Math.min(WORLD_W - 16, worldPt.x));
      const worldY = Math.max(16, Math.min(WORLD_H - 16, worldPt.y));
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
    if (encounter === 'run') {
      if (actionVerb === 'new_run') {
        this.gambit = createInitialGambitRun(Date.now() & 0xffff);
      } else if (this.activeEncounter === 'run' && actionVerb === 'init' && this.renderer.getParseResult()?.root) {
        return;
      }
      this.cancelStreaming();
      this.activeEncounter = 'run';
      this.callbacks.onEncounterChange?.('run');
      arcadeAudio.playConfirm();
      const src = buildGambitOpenUI(this.gambit);
      const shouldStreamIntro =
        !this.hasStreamedRunIntro &&
        actionVerb === 'init' &&
        this.gambit.turns === 0 &&
        this.gambit.phase === 'opener';
      if (shouldStreamIntro) {
        this.hasStreamedRunIntro = true;
        this.renderer.scrollBy(-9999);
        this.streamStaticOpenUI(src, false, 44, 18);
      } else {
        const parseRes = this.renderer.updateSourceInPlace(src);
        this.renderer.scrollBy(-9999);
        this.callbacks.onStreamUpdate?.(src, false, parseRes, this.latestErrors);
      }
      const offlineJev = synthesizeOfflineGambitJev(this.gambit);
      this.callbacks.onJevUpdate?.({
        model: 'typesafe-jev-system-1',
        latencyMs: 18,
        mode: 'replay',
        summary:
          this.liveAvailable && !this.forceReplay
            ? `Floor ${this.gambit.floor}/${this.gambit.maxFloors} • Querying live Jev...`
            : `Floor ${this.gambit.floor}/${this.gambit.maxFloors} • Phase ${this.gambit.phase.toUpperCase()} • ${this.gambit.jevMutationsTriggered} Mutations`,
        answers: offlineJev,
      });
      if (this.liveAvailable && !this.forceReplay) {
        void this.refreshGambitJevInBackground(actionVerb);
      }
      return;
    }
    if (
      encounter === this.activeEncounter &&
      actionVerb === 'init' &&
      this.renderer.getParseResult()?.root
    ) {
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

    const feedback =
      this.pendingFeedback ||
      (encounter === 'oracle'
        ? 'Draw an Arcana card below (reversed cards carry high power and a curse!).'
        : encounter === 'merchant'
          ? 'Flip coins, lock & roll haggle dice, or gear up for the Dragon!'
          : encounter === 'chest'
            ? 'Roll locked dice to crack the Cursed Chest or wager a Mimic Coin!'
            : encounter === 'skull'
              ? 'Push Skull Checkpoints to mutate dungeon rules & scale payouts, or Cash Out!'
              : this.progress.dragon.defeated
                ? this.progress.lastFeedback
                : 'Use your evolved Fate craft, Fire Slash, or Void Lance to break the Wyrm!');
    this.pendingFeedback = '';

    if (this.liveAvailable && !this.forceReplay) {
      const ok = await this.runLiveEncounter(encounter, actionVerb, actionDetail, feedback);
      if (ok) return;
      // If cancelled because the user navigated away, do not overwrite with a replay
      if (this.activeEncounter !== encounter) return;
    }

    const offlineAnswers = synthesizeOfflineJevAnswers(this.progress, encounter, actionVerb);
    ingestJevDecision(this.progress, encounter, offlineAnswers, Date.now());
    const baseJev: JevDecisionResult = {
      model: 'typesafe-jev-system-1',
      latencyMs: 42,
      mode: 'replay',
      summary: `Fate Omen: ${this.progress.fate.omen.toUpperCase()} • ${this.progress.fate.activeTwist.toUpperCase()} (${this.progress.fate.jevChain.length} chain steps)`,
      answers: offlineAnswers,
    };
    this.lastJevAnswers = baseJev.answers;
    this.progress.stats.jevDecisions += 1;
    this.progress.stats.uiScreensStreamed += 1;
    const scene = buildDynamicScene(this.progress, encounter, feedback, baseJev);
    this.callbacks.onJevUpdate?.(scene.jev);
    this.streamStaticOpenUI(scene.openui);
  }

  streamStaticOpenUI(source: string, instant = false, chunkSize = 18, intervalMs = 24): void {
    this.cancelStreaming();
    this.renderer.reset();

    if (instant) {
      const res = this.renderer.setSource(source, true);
      this.callbacks.onStreamUpdate?.(source, false, res, this.latestErrors);
      return;
    }

    let cursor = 0;
    const stepSize = Math.max(1, chunkSize);
    this.callbacks.onStreamUpdate?.('', true, null, []);

    this.replayTimer = window.setInterval(() => {
      const nextCursor = Math.min(source.length, cursor + stepSize);
      const chunk = source.slice(cursor, nextCursor);
      cursor = nextCursor;
      const done = cursor >= source.length;
      const res = this.renderer.appendChunk(chunk, done);
      this.callbacks.onStreamUpdate?.(this.renderer.getSource(), !done, res, this.latestErrors);
      if (done && this.replayTimer !== null) {
        window.clearInterval(this.replayTimer);
        this.replayTimer = null;
      }
    }, Math.max(8, intervalMs));
  }

  private stripCodeFences(raw: string): string {
    return raw
      .replace(/^```[a-zA-Z0-9_-]*\s*\r?\n/, '')
      .replace(/\r?\n```\s*$/, '');
  }

  private buildScopedState(encounter: EncounterKind): Record<string, unknown> {
    if (encounter === 'oracle') {
      return {
        encounter: 'oracle',
        questStep: this.progress.questStep,
        level: this.progress.level,
        gold: this.progress.gold,
        blessing: this.progress.blessing,
        inventory: this.progress.inventory,
      };
    }
    if (encounter === 'merchant') {
      return {
        encounter: 'merchant',
        questStep: this.progress.questStep,
        gold: this.progress.gold,
        blessing: this.progress.blessing,
        secretVaultUnlocked: this.progress.secretVaultUnlocked,
        inventory: this.progress.inventory,
        shopPrices: getShopPrices(this.progress),
      };
    }
    if (encounter === 'chest') {
      return {
        encounter: 'chest',
        hero: { hp: this.progress.hp, maxHp: this.progress.maxHp, gold: this.progress.gold },
        chestOpened: this.progress.fate.chestOpened,
        mimicRevealed: this.progress.fate.chestMimicRevealed,
        skulls: this.progress.fate.skulls,
      };
    }
    if (encounter === 'skull') {
      return {
        encounter: 'skull',
        hero: { hp: this.progress.hp, maxHp: this.progress.maxHp, gold: this.progress.gold },
        skulls: this.progress.fate.skulls,
        maxSkulls: this.progress.fate.maxSkulls,
        activeRuleTwists: this.progress.fate.activeRuleTwists,
        relics: this.progress.fate.relics,
      };
    }
    return {
      encounter: 'dragon',
      questStep: this.progress.questStep,
      hero: { hp: this.progress.hp, maxHp: this.progress.maxHp, level: this.progress.level },
      blessing: this.progress.blessing,
      inventory: this.progress.inventory,
      dragon: this.progress.dragon,
      recentTurns: this.progress.turnLog,
    };
  }

  private async runLiveEncounter(
    encounter: EncounterKind,
    actionVerb: string,
    actionDetail: string,
    feedback: string,
  ): Promise<boolean> {
    const controller = new AbortController();
    this.streamAbort = controller;
    this.renderer.reset();
    this.renderer.setLoadingMessage('JEV SYSTEM-1 DECIDING');
    this.callbacks.onStreamUpdate?.('', true, null, []);

    const stateSnapshot = {
      ...this.buildScopedState(encounter),
      fate: {
        omen: this.progress.fate.omen,
        activeTwist: this.progress.fate.activeTwist,
        skulls: this.progress.fate.skulls,
        craftTier: this.progress.fate.craftTier,
        dominantCraft: this.progress.fate.dominantCraft,
        relics: this.progress.fate.relics,
        curses: this.progress.fate.curses,
        lastDiceRoll: this.progress.fate.lastDiceRoll,
        lastCoins: this.progress.fate.lastCoins,
      },
    };
    const availableActions = getAvailableActions(this.progress, encounter);
    const recursivePayload = buildRecursiveJevPayload(this.progress, encounter, actionVerb, actionDetail);

    let jevResult: JevDecisionResult | null = null;
    try {
      const jevRes = await fetch('/api/jev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(recursivePayload),
      });
      if (!jevRes.ok) throw new Error(`Jev HTTP ${jevRes.status}`);
      const jevData = (await jevRes.json()) as {
        model: string;
        latencyMs: number;
        answers: JevDecisionResult['answers'];
      };
      this.lastJevAnswers = jevData.answers;
      ingestJevDecision(this.progress, encounter, jevData.answers, Date.now());
      this.progress.stats.jevDecisions += 1;
      jevResult = {
        model: jevData.model,
        latencyMs: jevData.latencyMs,
        mode: 'live',
        summary: `Jev-on-Jev (${this.progress.fate.jevChain.length} turns) • Omen ${this.progress.fate.omen.toUpperCase()} in ${jevData.latencyMs}ms.`,
        answers: jevData.answers,
      };
      this.callbacks.onJevUpdate?.(jevResult);
      this.renderer.setLoadingMessage(`JEV ${jevResult.latencyMs}MS • STREAMING UI`);
    } catch (err) {
      if (this.streamAbort !== controller) return true;
      console.warn('Live Jev call failed, falling back to replay:', err);
      return false;
    }

    if (encounter === 'dragon' && this.progress.dragon.defeated) {
      const victoryScene = buildDynamicScene(this.progress, 'dragon', feedback, jevResult);
      this.streamStaticOpenUI(victoryScene.openui);
      return true;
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
            `What just happened: ${feedback}`,
            `Quest Objective: ${getQuestObjective(this.progress).stepLabel}`,
            `Encounter State: ${JSON.stringify(stateSnapshot)}`,
            `Jev AI Guidance (use this to shape NPC tone/advice, do NOT show raw confidence numbers): ${JSON.stringify(jevResult.answers)}`,
            `availableActions (emit Buttons using ONLY these exact verb/target/payload values): ${JSON.stringify(availableActions)}`,
            'Generate a clean, exciting in-world RPG screen in OpenUI Lang.',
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
            return Boolean(finalRes?.root);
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
            } catch (parseErr) {
              console.warn('Ignoring malformed SSE chunk:', parseErr);
            }
        }
      }
      window.clearTimeout(ttftTimer);
      const cleaned = this.stripCodeFences(rawAccum);
      const finalRes = this.renderer.setSource(cleaned, true);
      this.callbacks.onStreamUpdate?.(cleaned, false, finalRes, this.latestErrors);
      return Boolean(finalRes?.root);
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
    const rawTarget = String(event.params?.target || '');
    const choiceValue = event.params?.choiceValue ? String(event.params.choiceValue) : '';
    const target = verb === 'map_pick' && choiceValue ? choiceValue : rawTarget;
    const payload = String(event.params?.payload || '');

    if (this.activeEncounter === 'run') {
      const res = applyGambitAction(this.gambit, verb, target, payload, performance.now());
      if (res.handled) {
        if (res.sfx === 'coin') arcadeAudio.playCoin();
        else if (res.sfx === 'hit') arcadeAudio.playHit();
        else if (res.sfx === 'fanfare') arcadeAudio.playFanfare();
        else arcadeAudio.playConfirm();

        const src = buildGambitOpenUI(this.gambit);
        const parseRes = this.renderer.updateSourceInPlace(src);
        if (res.phaseChanged) {
          this.renderer.scrollBy(-9999);
        }
        const jevSummary: JevDecisionResult = {
          model: 'typesafe-jev-system-1',
          latencyMs: 18,
          mode: 'replay',
          summary:
            this.liveAvailable && !this.forceReplay && verb !== 'dice_select'
              ? `Floor ${this.gambit.floor}/${this.gambit.maxFloors} • Querying live Jev...`
              : `Floor ${this.gambit.floor}/${this.gambit.maxFloors} • ${this.gambit.activeJevMutations.length} Jev Counter(s) Active`,
          answers: synthesizeOfflineGambitJev(this.gambit),
        };
        this.callbacks.onJevUpdate?.(jevSummary);
        this.callbacks.onStreamUpdate?.(src, false, parseRes, this.latestErrors);
        if (verb !== 'dice_select' && this.liveAvailable && !this.forceReplay) {
          void this.refreshGambitJevInBackground(verb);
        }
      }
      return;
    }

    if (verb === 'leave' || verb === 'flee' || verb === 'retreat') {
      if (this.activeEncounter === 'playground') {
        void this.enterEncounter('run');
        return;
      }
      this.enterExplore();
      return;
    }

    if (this.activeEncounter === 'playground') {
      arcadeAudio.playConfirm();
      const targetDesc = [target, payload].filter(Boolean).join(' • ') || event.humanFriendlyMessage || 'widget';
      this.progress.unlockToast = {
        title: `PLAYGROUND: ${verb.toUpperCase()}`,
        subtitle: targetDesc,
        untilMs: performance.now() + 2000,
      };
      this.callbacks.onJevUpdate?.({
        model: 'playground-sandbox',
        latencyMs: 0,
        mode: this.liveAvailable && !this.forceReplay ? 'live' : 'replay',
        summary: `Widget event "${verb}" -> ${targetDesc}`,
        answers: this.lastJevAnswers ?? {},
      });
      return;
    }

    if (
      this.activeEncounter === 'merchant' ||
      this.activeEncounter === 'dragon' ||
      this.activeEncounter === 'oracle' ||
      this.activeEncounter === 'chest' ||
      this.activeEncounter === 'skull'
    ) {
      const res = applyGameAction(
        this.progress,
        this.activeEncounter,
        verb,
        target,
        payload,
        this.lastJevAnswers,
        performance.now(),
      );
      if (res.sfx === 'coin') arcadeAudio.playCoin();
      else if (res.sfx === 'hit') arcadeAudio.playHit();
      else if (res.sfx === 'fanfare') arcadeAudio.playFanfare();
      else arcadeAudio.playConfirm();

      this.refreshEncounterInPlace(
        this.activeEncounter,
        verb,
        `${target} ${payload}`.trim(),
        res.feedback,
      );
    }
  }

  private refreshEncounterInPlace(
    encounter: EncounterKind,
    verb: string,
    detail: string,
    feedback: string,
  ): void {
    this.cancelStreaming();
    const isSettingOnly = verb === 'dice_toggle_lock';

    if (!isSettingOnly && (!this.liveAvailable || this.forceReplay)) {
      const offlineAnswers = synthesizeOfflineJevAnswers(this.progress, encounter, verb);
      ingestJevDecision(this.progress, encounter, offlineAnswers, Date.now());
      this.lastJevAnswers = offlineAnswers;
      this.progress.stats.jevDecisions += 1;
    }

    const jevSnapshot: JevDecisionResult = {
      model: 'typesafe-jev-system-1',
      latencyMs: this.liveAvailable && !this.forceReplay ? 0 : 42,
      mode: this.liveAvailable && !this.forceReplay ? 'live' : 'replay',
      summary: `Fate Omen: ${this.progress.fate.omen.toUpperCase()} • ${this.progress.fate.activeTwist.toUpperCase()}`,
      answers: this.lastJevAnswers ?? {},
    };

    const scene = buildDynamicScene(this.progress, encounter, feedback, jevSnapshot);
    this.progress.stats.uiScreensStreamed += 1;
    const parseRes = this.renderer.updateSourceInPlace(scene.openui);
    if (verb === 'new-game') {
      this.renderer.scrollBy(-9999);
    }
    this.callbacks.onJevUpdate?.(jevSnapshot);
    this.callbacks.onStreamUpdate?.(scene.openui, false, parseRes, this.latestErrors);

    if (!isSettingOnly && this.liveAvailable && !this.forceReplay) {
      void this.refreshJevInBackground(encounter, verb, detail, feedback);
    }
  }

  private async refreshJevInBackground(
    encounter: EncounterKind,
    actionVerb: string,
    actionDetail: string,
    feedback: string,
  ): Promise<void> {
    try {
      const payload = buildRecursiveJevPayload(this.progress, encounter, actionVerb, actionDetail);
      const jevRes = await fetch('/api/jev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!jevRes.ok || this.activeEncounter !== encounter) return;
      const jevData = (await jevRes.json()) as {
        model: string;
        latencyMs: number;
        answers: JevDecisionResult['answers'];
      };
      if (this.activeEncounter !== encounter) return;

      this.lastJevAnswers = jevData.answers;
      ingestJevDecision(this.progress, encounter, jevData.answers, Date.now());
      this.progress.stats.jevDecisions += 1;
      const jevResult: JevDecisionResult = {
        model: jevData.model,
        latencyMs: jevData.latencyMs,
        mode: 'live',
        summary: `Jev-on-Jev (${this.progress.fate.jevChain.length} turns) • Omen ${this.progress.fate.omen.toUpperCase()} in ${jevData.latencyMs}ms.`,
        answers: jevData.answers,
      };
      this.callbacks.onJevUpdate?.(jevResult);
      const scene = buildDynamicScene(this.progress, encounter, feedback, jevResult);
      if (scene.openui !== this.renderer.getSource()) {
        const res = this.renderer.updateSourceInPlace(scene.openui);
        this.callbacks.onStreamUpdate?.(scene.openui, false, res, this.latestErrors);
      }
    } catch (err) {
      console.debug('Background Jev update skipped:', err);
    }
  }

  private async refreshGambitJevInBackground(lastVerb: string): Promise<void> {
    try {
      const payload = buildGambitJevPayload(this.gambit, lastVerb);
      const jevRes = await fetch('/api/jev', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!jevRes.ok) {
        if (this.activeEncounter === 'run') {
          this.callbacks.onJevUpdate?.({
            model: 'typesafe-jev-system-1',
            latencyMs: 18,
            mode: 'replay',
            summary: `Offline Jev fallback (HTTP ${jevRes.status})`,
            answers: synthesizeOfflineGambitJev(this.gambit),
          });
        }
        return;
      }
      if (this.activeEncounter !== 'run') return;
      const jevData = (await jevRes.json()) as {
        model: string;
        latencyMs: number;
        answers: JevDecisionResult['answers'];
      };
      if (this.activeEncounter !== 'run') return;
      ingestGambitJevDecision(this.gambit, jevData.answers);
      this.callbacks.onJevUpdate?.({
        model: jevData.model,
        latencyMs: jevData.latencyMs,
        mode: 'live',
        summary: `Jev-on-Jev (${this.gambit.jevChain.length} steps) • ${this.gambit.activeJevMutations.join(', ') || 'adapting'} in ${jevData.latencyMs}ms`,
        answers: jevData.answers,
      });
    } catch (err) {
      if (this.activeEncounter === 'run') {
        const msg = err instanceof Error ? err.message : 'network error';
        this.callbacks.onJevUpdate?.({
          model: 'typesafe-jev-system-1',
          latencyMs: 18,
          mode: 'replay',
          summary: `Offline Jev fallback (${msg})`,
          answers: synthesizeOfflineGambitJev(this.gambit),
        });
      }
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
    const quest = getQuestObjective(this.progress);
    const omenColor = getOmenColor(this.progress.fate.omen, theme);
    drawDungeonArena(ctx, viewport, this.arena, theme, nowMs, this.touchMode, omenColor);

    // Highlight recommended quest NPC with a pulsing golden ring in explore mode
    if (this.activeEncounter === 'explore' && quest.recommendedEncounter) {
      const targetNpc = this.arena.entities.find((e) => e.encounter === quest.recommendedEncounter);
      if (targetNpc) {
        const pt = worldToScreen(targetNpc.x, targetNpc.y - 10, viewport);
        const rad = 18 + Math.sin(nowMs / 200) * 4;
        ctx.save();
        ctx.strokeStyle = theme.accent;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, rad, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }

    if (this.activeEncounter === 'explore' && this.walkTarget) {
      const wt = worldToScreen(this.walkTarget.x, this.walkTarget.y, viewport);
      const tx = Math.round(wt.x);
      const ty = Math.round(wt.y);
      const pulse = 6 + Math.sin(nowMs / 140) * 2;
      ctx.save();
      ctx.strokeStyle = theme.accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(tx - pulse, ty - pulse, pulse * 2, pulse * 2);
      ctx.restore();
    }

    if (this.activeEncounter === 'explore') {
      // Compact Canvas-native Hero HUD strip at top-left
      const compactHud = viewport.w < 460;
      const hudX = compactHud ? 8 : 12;
      const hudY = compactHud ? 8 : 12;
      const hasSword = this.progress.inventory.firebrandBlade || this.progress.inventory.voidLance;
      const hasShield = this.progress.inventory.aegisBuckler;
      const gearExtra = (hasSword ? 22 : 0) + (hasShield ? 22 : 0);
      const hudW = (compactHud ? 220 : 268) + gearExtra;
      const hudH = compactHud ? 28 : 34;
      ctx.save();
      ctx.fillStyle = 'rgba(8, 10, 20, 0.86)';
      ctx.fillRect(hudX, hudY, hudW, hudH);
      ctx.strokeStyle = theme.borderInner;
      ctx.lineWidth = 2;
      ctx.strokeRect(hudX, hudY, hudW, hudH);
      drawSprite(ctx, 'heart', hudX + 6, hudY + (compactHud ? 4 : 5), compactHud ? 1.25 : 1.5, 0, false);
      ctx.font = `${compactHud ? 8 : 9}px ${theme.fontFamily}`;
      ctx.fillStyle = theme.text;
      ctx.textBaseline = 'top';
      ctx.fillText(
        `HP ${this.progress.hp}/${this.progress.maxHp}`,
        hudX + (compactHud ? 28 : 34),
        hudY + (compactHud ? 10 : 11),
      );
      drawSprite(
        ctx,
        'coin',
        hudX + (compactHud ? 116 : 132),
        hudY + (compactHud ? 4 : 5),
        compactHud ? 1.25 : 1.5,
        Math.floor(nowMs / 300) % 2 === 0 ? 0 : 1,
        false,
      );
      ctx.fillStyle = theme.accent;
      ctx.fillText(`${this.progress.gold}g`, hudX + (compactHud ? 138 : 158), hudY + (compactHud ? 10 : 11));
      ctx.fillStyle = theme.info;
      ctx.fillText(`LV${this.progress.level}`, hudX + (compactHud ? 186 : 216), hudY + (compactHud ? 10 : 11));
      let gearX = hudX + (compactHud ? 222 : 262);
      if (hasSword) {
        drawSprite(ctx, 'sword', gearX, hudY + (compactHud ? 4 : 5), compactHud ? 1.2 : 1.4, 0, false);
        gearX += 22;
      }
      if (hasShield) {
        drawSprite(ctx, 'shield', gearX, hudY + (compactHud ? 4 : 5), compactHud ? 1.2 : 1.4, 0, false);
      }
      ctx.restore();

      // Skull Checkpoint, Favored Craft Tier & Omen banner in explore mode
      const hud = getFateHudSummary(this.progress);
      const qText = compactHud
        ? `${hud.skullLabel} • ${hud.craftLabel}`
        : `${hud.skullLabel} • ${hud.craftLabel} • ${hud.omenLabel}`;
      const qY = hudY + hudH + 6;
      const qW = Math.min(viewport.w - 16, compactHud ? 260 : 420);
      ctx.save();
      ctx.fillStyle = 'rgba(10, 14, 28, 0.88)';
      ctx.fillRect(hudX, qY, qW, 22);
      ctx.strokeStyle = omenColor ?? theme.accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(hudX, qY, qW, 22);
      ctx.restore();
      drawFittedPixelText(ctx, qText, hudX + 8, qY + 7, qW - 16, omenColor ?? theme.accent, 8, 6, theme.fontFamily);
    }

    if (this.activeEncounter !== 'explore') {
      ctx.save();
      ctx.fillStyle = 'rgba(5, 7, 16, 0.68)';
      ctx.fillRect(viewport.x, viewport.y, viewport.w, viewport.h);
      ctx.restore();

      const overlay = this.getOverlayViewport(viewport);
      this.renderer.render(ctx, overlay, nowMs);

      // Draw animated encounter sprite portrait on the top-right corner of the overlay
      const spriteId =
        this.activeEncounter === 'run'
          ? this.gambit.phase === 'opener' || this.gambit.phase === 'shrine'
            ? 'oracle'
            : this.gambit.phase === 'wager' || this.gambit.phase === 'market'
              ? 'goblin'
              : this.gambit.phase === 'skull'
                ? 'skull'
                : this.gambit.phase === 'combat'
                  ? this.gambit.enemyId === 'dragon'
                    ? 'dragon'
                    : this.gambit.enemyId === 'mimic'
                      ? 'chest'
                      : this.gambit.enemyId === 'warden'
                        ? 'skull'
                        : 'goblin'
                  : this.gambit.phase === 'autopsy'
                    ? this.gambit.won
                      ? 'hero'
                      : 'skull'
                    : 'oracle'
          : this.activeEncounter === 'merchant'
            ? 'goblin'
            : this.activeEncounter === 'dragon'
              ? 'dragon'
              : this.activeEncounter === 'oracle'
                ? 'oracle'
                : this.activeEncounter === 'chest'
                  ? 'chest'
                  : this.activeEncounter === 'skull'
                    ? 'skull'
                    : 'hero';
      const frame: 0 | 1 = Math.floor(nowMs / 280) % 2 === 0 ? 0 : 1;
      const scale = spriteId === 'dragon' ? 1.1 : 1.35;
      const px = overlay.x + overlay.w - (spriteId === 'dragon' ? 38 : 30);
      const py = Math.max(0, overlay.y - 11);
      drawSprite(ctx, spriteId, px, py, scale, frame, false);
    }

    // Animated Unlock Toast banner (rendered above everything when active)
    const activeToast =
      this.activeEncounter === 'run' ? this.gambit.unlockToast : this.progress.unlockToast;
    if (activeToast && nowMs < activeToast.untilMs) {
      const toastW = Math.min(viewport.w - 16, 356);
      const subLines = wrapPixelText(
        ctx,
        activeToast.subtitle,
        toastW - 20,
        8,
        theme.fontFamily,
      );
      const toastH = 26 + subLines.length * 13 + 4;
      const tx = Math.round(viewport.x + (viewport.w - toastW) / 2);
      const ty = Math.round(viewport.y + viewport.h - toastH - 12);
      ctx.save();
      ctx.fillStyle = theme.panelBg;
      ctx.fillRect(tx, ty, toastW, toastH);
      ctx.strokeStyle = theme.success;
      ctx.lineWidth = 2;
      ctx.strokeRect(tx, ty, toastW, toastH);
      ctx.restore();
      drawFittedPixelText(
        ctx,
        `* ${activeToast.title}`,
        tx + toastW / 2,
        ty + 7,
        toastW - 16,
        theme.success,
        9,
        7,
        theme.fontFamily,
        'center',
      );
      for (let i = 0; i < subLines.length; i++) {
        drawFittedPixelText(
          ctx,
          subLines[i],
          tx + toastW / 2,
          ty + 23 + i * 13,
          toastW - 16,
          theme.text,
          8,
          6,
          theme.fontFamily,
          'center',
        );
      }
    }
  }
}
