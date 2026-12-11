import { describe, expect, it } from 'vitest';
import { createParser } from '@openuidev/lang-core';
import { OpenUICanvasRenderer } from '../../renderer/canvasRenderer.ts';
import { arcadeJSONSchema } from '../../renderer/spec.ts';
import {
  applyGambitAction,
  buildGambitOpenUI,
  createInitialGambitRun,
  getLegalGambitActions,
  type GambitAction,
  type GambitRunState,
} from '../gambitRun.ts';
import { createSeededRng } from '../rng.ts';

type BotKind = 'smart' | 'spam' | 'random';

function chooseSmartGambitAction(state: GambitRunState): GambitAction {
  const acts = getLegalGambitActions(state);
  if (state.phase === 'opener') {
    return acts.find((a) => a.target === 'iron_buckler') ?? acts[0];
  }
  if (state.phase === 'map') {
    if (state.hp < 32) {
      const safe = acts.find((a) => a.target === 'market' || a.target === 'shrine');
      if (safe) return safe;
    }
    return (
      acts.find((a) => a.target === 'shrine') ??
      acts.find((a) => a.target === 'market') ??
      acts.find((a) => a.target === 'wager') ??
      acts[0]
    );
  }
  if (state.phase === 'combat') {
    const endTurn = acts.find((a) => a.verb === 'end_turn')!;
    const slots = acts.filter((a) => a.verb === 'slot_use');
    if (slots.length === 0) {
      return endTurn;
    }
    // Check across all unused dice for best slot priority:
    const jam = slots.find((s) => s.target === 'jam');
    const liveLeft = state.enemyChambers.slice(state.enemyChamberIdx).filter((s) => s === 'live').length;
    if (jam && (state.dampenerActive && !state.dampenerBroken || liveLeft > 0 && state.shield < state.enemyThreatDmg)) {
      return jam;
    }
    const coin = slots.find((s) => s.target === 'coin_amp');
    const unusedDice = state.rolledDice.filter((d) => !d.used).length;
    if (coin && unusedDice >= 2) return coin;
    if (state.shield < state.enemyThreatDmg && liveLeft > 0) {
      const buckler = slots.find((s) => s.target === 'buckler');
      if (buckler) return buckler;
    }
    const fang = slots.find((s) => s.target === 'odd_fang');
    if (fang) return fang;
    const fire = slots.find((s) => s.target === 'firebrand');
    if (fire) return fire;
    return slots[0];
  }
  if (state.phase === 'wager') {
    if (state.wagerPeek === 'live') return acts.find((a) => a.verb === 'wager_dealer') ?? acts[0];
    if (state.wagerPeek === 'blank') return acts.find((a) => a.verb === 'wager_self') ?? acts[0];
    const peek = acts.find((a) => a.verb === 'wager_peek');
    if (peek && state.gold >= 30) return peek;
    const rem = state.wagerChambers.slice(state.wagerIdx);
    const live = rem.filter((s) => s === 'live').length;
    const blank = rem.length - live;
    return live > blank
      ? acts.find((a) => a.verb === 'wager_dealer') ?? acts[0]
      : acts.find((a) => a.verb === 'wager_self') ?? acts[0];
  }
  if (state.phase === 'shrine') {
    return (
      acts.find((a) => a.target === 'odd_fang_pact') ??
      acts.find((a) => a.target === 'extra_d8_pact') ??
      acts.find((a) => a.target === 'vital_bloom') ??
      acts[0]
    );
  }
  if (state.phase === 'market') {
    return (
      acts.find((a) => a.target === 'tonic') ??
      acts.find((a) => a.target === 'odd_fang') ??
      acts.find((a) => a.target === 'extra_d8') ??
      acts.find((a) => a.verb === 'market_leave')!
    );
  }
  if (state.phase === 'skull') {
    return state.maxHp >= 40 && state.hp >= 36
      ? acts.find((a) => a.verb === 'skull_push') ?? acts[0]
      : acts.find((a) => a.verb === 'skull_cashout') ?? acts[0];
  }
  return acts[0];
}

function chooseSpamGambitAction(state: GambitRunState): GambitAction {
  const acts = getLegalGambitActions(state);
  return (
    acts.find((a) => a.verb === 'skull_push') ??
    acts.find((a) => a.verb === 'wager_self') ??
    acts.find((a) => a.verb === 'market_coin') ??
    acts.find((a) => a.verb === 'market_leave') ??
    acts.find((a) => a.verb === 'end_turn') ??
    acts[0]
  );
}

function simulateGambitRun(bot: BotKind, seed: number): GambitRunState {
  const state = createInitialGambitRun(seed);
  const rng = createSeededRng(seed * 997 + 13);
  for (let step = 0; step < 160 && !state.finished; step++) {
    const acts = getLegalGambitActions(state);
    if (acts.length === 0) break;
    const action =
      bot === 'smart'
        ? chooseSmartGambitAction(state)
        : bot === 'spam'
          ? chooseSpamGambitAction(state)
          : acts[Math.floor(rng() * acts.length) % acts.length];
    applyGambitAction(state, action.verb, action.target, action.payload);
  }
  return state;
}

describe('SILICON GAMBIT balance, mortality, anti-spam & OpenUI validity', () => {
  it('enforces real mortality, zero timeouts, skill gap >= 25%, and active Jev mutations across 180 runs', () => {
    const stats: Record<BotKind, { wins: number; deaths: number; timeouts: number; jev: number; floorSum: number }> = {
      smart: { wins: 0, deaths: 0, timeouts: 0, jev: 0, floorSum: 0 },
      spam: { wins: 0, deaths: 0, timeouts: 0, jev: 0, floorSum: 0 },
      random: { wins: 0, deaths: 0, timeouts: 0, jev: 0, floorSum: 0 },
    };

    for (const bot of ['smart', 'spam', 'random'] as const) {
      for (let i = 1; i <= 60; i++) {
        const res = simulateGambitRun(bot, i * 37 + 19);
        if (res.won) stats[bot].wins += 1;
        if (res.dead) stats[bot].deaths += 1;
        if (!res.finished) stats[bot].timeouts += 1;
        stats[bot].jev += res.jevMutationsTriggered;
        stats[bot].floorSum += res.floor;
      }
    }

    expect(stats.smart.timeouts).toBe(0);
    expect(stats.spam.timeouts).toBe(0);
    expect(stats.random.timeouts).toBe(0);

    const smartWinPct = (stats.smart.wins / 60) * 100;
    const spamWinPct = (stats.spam.wins / 60) * 100;
    const randWinPct = (stats.random.wins / 60) * 100;
    const randDeathPct = (stats.random.deaths / 60) * 100;
    const spamDeathPct = (stats.spam.deaths / 60) * 100;
    const avgSmartJev = stats.smart.jev / 60;

    // Report exact numbers cleanly on failure too
    expect(randDeathPct, `random death %=${randDeathPct}`).toBeGreaterThanOrEqual(60);
    expect(spamDeathPct, `spam death %=${spamDeathPct}`).toBeGreaterThanOrEqual(70);
    expect(spamWinPct, `spam win %=${spamWinPct}`).toBeLessThanOrEqual(20);
    expect(smartWinPct, `smart win %=${smartWinPct} (rand=${randWinPct}%)`).toBeGreaterThanOrEqual(40);
    expect(smartWinPct, `smart win %=${smartWinPct} too trivial`).toBeLessThanOrEqual(90);
    expect(smartWinPct - randWinPct, `smart=${smartWinPct}% vs rand=${randWinPct}%`).toBeGreaterThanOrEqual(25);
    expect(avgSmartJev, `avgSmartJev=${avgSmartJev}`).toBeGreaterThanOrEqual(0.5);
  });

  it('produces zero-error distinct OpenUI Lang across all 8 SILICON GAMBIT phases', () => {
    const parser = createParser(arcadeJSONSchema, 'Stack');
    const seenRoots = new Set<string>();

    const checkPhase = (s: GambitRunState): void => {
      const src = buildGambitOpenUI(s);
      const parsed = parser.parse(src);
      expect(parsed.root, `phase=${s.phase} failed to parse`).not.toBeNull();
      expect(parsed.meta.errors, `phase=${s.phase} errors`).toEqual([]);
      expect(src).not.toMatch(/Decision Confidence|Probabilities|Jev System-1/i);
      seenRoots.add(`${s.phase}:${src.split('\n')[0]}`);

      const renderer = new OpenUICanvasRenderer();
      const setRes = renderer.setSource(src, true);
      expect(setRes.root).not.toBeNull();
    };

    const s = createInitialGambitRun(7);
    checkPhase(s); // opener

    applyGambitAction(s, 'opener_pick', 'solar_ember', 'upright');
    checkPhase(s); // combat (Floor 1)

    // Force kill Sentinel to reach Floor 2 Map
    s.enemyHp = 1;
    s.rolledDice = [{ sides: 6, value: 4, used: false }];
    s.selectedDieIndex = 0;
    applyGambitAction(s, 'slot_use', 'firebrand', '0');
    checkPhase(s); // map

    for (const doorKind of ['wager', 'shrine', 'market', 'skull'] as const) {
      const branch = createInitialGambitRun(9);
      applyGambitAction(branch, 'opener_pick', 'iron_buckler', 'upright');
      branch.floor = 1;
      branch.phase = 'map';
      applyGambitAction(branch, 'map_pick', doorKind, `f2_${doorKind}`);
      checkPhase(branch);
    }

    // Autopsy
    s.hp = 0;
    s.dead = true;
    s.finished = true;
    s.phase = 'autopsy';
    checkPhase(s);

    expect(seenRoots.size).toBeGreaterThanOrEqual(7);
  });

  it('routes map_pick explicitly and rejects invalid ChoiceList fallback targets instead of silently entering skull', () => {
    for (const [kind, expectedPhase] of [
      ['wager', 'wager'],
      ['shrine', 'shrine'],
      ['market', 'market'],
      ['mimic', 'combat'],
      ['skull', 'skull'],
    ] as const) {
      const s = createInitialGambitRun(11);
      s.phase = 'map';
      s.unlockToast = { title: 'OLD', subtitle: 'old', untilMs: 999999 };
      const res = applyGambitAction(s, 'map_pick', kind, 'select');
      expect(res.handled).toBe(true);
      expect(res.phaseChanged).toBe(true);
      expect(s.phase).toBe(expectedPhase);
      expect(s.unlockToast).toBeNull();
    }

    const bad = createInitialGambitRun(12);
    bad.phase = 'map';
    const badRes = applyGambitAction(bad, 'map_pick', 'door', 'select');
    expect(badRes.handled).toBe(false);
    expect(bad.phase).toBe('map');
  });

  it('prevents market gold theft at full HP or 5-die cap and finishes combat on Void Crit kills', () => {
    const m = createInitialGambitRun(21);
    m.phase = 'market';
    m.gold = 90;
    m.hp = m.maxHp;
    m.dicePoolSpecs = [{ sides: 6 }, { sides: 6 }, { sides: 6 }, { sides: 8 }, { sides: 10, cursed: true }];

    applyGambitAction(m, 'market_buy', 'tonic', '22');
    expect(m.gold).toBe(90);
    expect(m.marketBought).toEqual([]);

    applyGambitAction(m, 'market_buy', 'extra_d8', '38');
    expect(m.gold).toBe(90);
    expect(m.dicePoolSpecs.length).toBe(5);

    // Mimic kill awards an unclaimed relic + 65g
    const c = createInitialGambitRun(33);
    applyGambitAction(c, 'opener_pick', 'solar_ember', 'upright');
    c.phase = 'map';
    applyGambitAction(c, 'map_pick', 'mimic', 'select');
    c.enemyHp = 1;
    c.rolledDice = [{ sides: 6, value: 4, used: false }];
    c.selectedDieIndex = 0;
    const mimicRes = applyGambitAction(c, 'slot_use', 'firebrand', '0');
    expect(mimicRes.phaseChanged).toBe(true);
    expect(c.relics.length).toBeGreaterThanOrEqual(2);

    // Iron Fortress grants +6 Max HP matching card description
    const f = createInitialGambitRun(44);
    applyGambitAction(f, 'opener_pick', 'iron_buckler', 'upright');
    expect(f.maxHp).toBe(44);
    expect(f.hp).toBe(44);
  });
});
