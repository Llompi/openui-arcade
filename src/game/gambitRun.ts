import type { JevQuestionAnswer } from '../renderer/types.ts';
import { createSeededRng, } from './rng.ts';

export type GambitPhase = 'opener' | 'map' | 'combat' | 'wager' | 'shrine' | 'market' | 'skull' | 'autopsy';
export type GambitNodeKind = 'combat' | 'mimic' | 'wager' | 'shrine' | 'market' | 'skull' | 'boss';
export type SlotRule = 'even' | 'le4' | 'any' | 'ge5' | 'odd';
export type EnemyStance = 'none' | 'spike_counter' | 'shield_breach' | 'mirror_core';
export type BossMutator = 'none' | 'anti_even' | 'shield_siphon' | 'loaded_barrel';
export type JevMutationId = 'even_dampener' | 'pierce_shell' | 'rigged_edge' | 'blood_reverie';

export interface GambitDie {
  sides: number;
  value: number;
  used: boolean;
  cursed?: boolean;
}

export interface GambitSlot {
  id: 'firebrand' | 'buckler' | 'coin_amp' | 'jam' | 'odd_fang';
  name: string;
  rule: SlotRule;
  used: boolean;
  locked: boolean;
  tone: 'accent' | 'success' | 'warning' | 'danger' | 'info';
}

export interface GambitFloorDoor {
  id: string;
  kind: GambitNodeKind;
  title: string;
  hint: string;
}

export interface GambitCardDef {
  id: string;
  numeral: string;
  name: string;
  effect: string;
  revEffect: string;
  curse: string;
  tone: 'accent' | 'success' | 'warning' | 'danger' | 'info';
  reversed?: boolean;
}

export interface GambitJevMemory {
  turn: number;
  phase: GambitPhase;
  slotBias: Record<SlotRule, number>;
  greedScore: number;
  mutation: JevMutationId | 'none';
  escalation: number;
}

export interface GambitAction {
  verb: string;
  target: string;
  payload: string;
  label: string;
}

export interface GambitRunState {
  seed: number;
  nonce: number;
  floor: number;
  maxFloors: number;
  phase: GambitPhase;
  hp: number;
  maxHp: number;
  shield: number;
  gold: number;
  skulls: number;
  turns: number;
  finished: boolean;
  won: boolean;
  dead: boolean;
  relics: string[];
  curses: string[];
  dicePoolSpecs: Array<{ sides: number; cursed?: boolean }>;
  rolledDice: GambitDie[];
  selectedDieIndex: number;
  slots: GambitSlot[];
  coinAmpActive: boolean;
  lastCoinResult: Array<{ face: 'heads' | 'tails' | 'edge'; label: string }>;
  coinStreak: number;
  enemyId: 'sentinel' | 'warden' | 'mimic' | 'dragon';
  enemyName: string;
  enemyHp: number;
  enemyMaxHp: number;
  enemyThreatDmg: number;
  enemyChambers: Array<'live' | 'blank'>;
  enemyChamberIdx: number;
  enemyPeek: 'live' | 'blank' | null;
  enemyStance: EnemyStance;
  enemyTurn: number;
  bossPhase2: boolean;
  bossMutator: BossMutator;
  dampenerActive: boolean;
  dampenerBroken: boolean;
  wagerChambers: Array<'live' | 'blank'>;
  wagerIdx: number;
  wagerShotsLeft: number;
  wagerPot: number;
  wagerPeek: 'live' | 'blank' | null;
  openerCards: GambitCardDef[];
  shrineCards: GambitCardDef[];
  floorDoors: GambitFloorDoor[];
  marketCoinUsed: boolean;
  marketBought: string[];
  slotBias: Record<SlotRule, number>;
  greedScore: number;
  activeJevMutations: JevMutationId[];
  jevChain: GambitJevMemory[];
  jevMutationsTriggered: number;
  lastFeedback: string;
  unlockToast: { title: string; subtitle: string; untilMs: number } | null;
}

const OPENER_CARDS: GambitCardDef[] = [
  {
    id: 'solar_ember',
    numeral: 'XIX',
    name: 'SOLAR EMBER',
    effect: 'Attack: +2 Fire DMG & reveal next enemy shell',
    revEffect: 'Attack: +4 Fire & peek (-5 Max HP)',
    curse: '-5 Max HP',
    tone: 'warning',
  },
  {
    id: 'iron_buckler',
    numeral: 'IX',
    name: 'IRON FORTRESS',
    effect: 'Defense: Shield fits 1-5 & +6 Max HP',
    revEffect: 'Defense: Shield fits 1-5 & +10 HP',
    curse: '-15g Tax',
    tone: 'info',
  },
  {
    id: 'loaded_pip',
    numeral: 'XVII',
    name: 'LOADED PIP',
    effect: 'Combo: First rolled die gets +2 every turn',
    revEffect: 'All dice +1 (+1 Cursed d10)',
    curse: 'Cursed d10 burns -4 on 1',
    tone: 'accent',
  },
];

const SHRINE_POOL: GambitCardDef[] = [
  {
    id: 'odd_fang_pact',
    numeral: 'XVI',
    name: 'DRAIN FANG',
    effect: 'Unlock Drain Fang [ODD] slot',
    revEffect: 'Drain Fang [ODD] + +25g',
    curse: '-6 HP Blood Pact',
    tone: 'danger',
  },
  {
    id: 'extra_d8_pact',
    numeral: 'I',
    name: 'ARCANE DIE',
    effect: 'Add +1 d8 Die to pool',
    revEffect: 'Add +1 d8 Die & +10 HP',
    curse: '-6 Max HP',
    tone: 'info',
  },
  {
    id: 'vital_bloom',
    numeral: 'III',
    name: 'EMPRESS BLOOM',
    effect: 'Restore +22 HP & +30g',
    revEffect: 'Full Heal & +50g',
    curse: 'Enemies +1 DMG',
    tone: 'success',
  },
  {
    id: 'gold_magnet',
    numeral: 'X',
    name: 'FORTUNE WHEEL',
    effect: '+65g & Edge Coin odds +15%',
    revEffect: '+110g & +1 Cursed d10',
    curse: '+1 Skull Escalation',
    tone: 'warning',
  },
  {
    id: 'mirror_coin',
    numeral: 'XVIII',
    name: 'MIRROR COIN',
    effect: 'Coin Amp Head chance 75%',
    revEffect: 'Coin Amp + Shield on Heads',
    curse: 'Tails hits -4 HP',
    tone: 'accent',
  },
  {
    id: 'void_spark',
    numeral: 'XIII',
    name: 'VOID SHARD',
    effect: 'Shatter Boss Armor +20% DMG',
    revEffect: 'Add +1 Cursed d10 Void Die',
    curse: '-8 HP Shock',
    tone: 'danger',
  },
];

function nextUnit(state: GambitRunState, salt = 0): number {
  state.nonce += 1;
  const rng = createSeededRng(state.seed * 7919 + state.nonce * 104729 + salt);
  return rng();
}

function buildChambers(state: GambitRunState, liveCount: number, blankCount: number): Array<'live' | 'blank'> {
  const arr: Array<'live' | 'blank'> = [];
  for (let i = 0; i < liveCount; i++) arr.push('live');
  for (let i = 0; i < blankCount; i++) arr.push('blank');
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(nextUnit(state, i * 19) * (i + 1)) % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function slotRuleMatches(dieVal: number, slot: GambitSlot, relics: string[]): boolean {
  if (slot.id === 'buckler' && relics.includes('iron_buckler')) {
    return dieVal <= 5;
  }
  switch (slot.rule) {
    case 'even':
      return dieVal % 2 === 0;
    case 'odd':
      return dieVal % 2 === 1;
    case 'le4':
      return dieVal <= 4;
    case 'ge5':
      return dieVal >= 5;
    case 'any':
    default:
      return true;
  }
}

function computeFirebrandDmg(val: number, state: GambitRunState, doubled: boolean): { dmg: number; reflect: number; firewallBlocked: boolean } {
  const effVal = doubled ? val * 2 : val;
  const isEvenRaw = val % 2 === 0;
  const firewallBlocked =
    state.enemyId === 'dragon' &&
    state.bossMutator === 'anti_even' &&
    !state.dampenerBroken &&
    isEvenRaw;
  if (firewallBlocked) {
    return { dmg: 0, reflect: 0, firewallBlocked: true };
  }
  const fireBonus = (state.relics.includes('solar_ember') ? 2 : 0) + state.skulls * 2;
  let dmg = isEvenRaw ? effVal * 2 + 3 + fireBonus : effVal + 4 + fireBonus;
  if (state.relics.includes('void_spark')) dmg = Math.round(dmg * 1.2);
  if (state.dampenerActive && !state.dampenerBroken && isEvenRaw) {
    dmg = Math.max(2, Math.round(dmg * 0.6));
  }
  const reflect =
    state.enemyStance === 'mirror_core'
      ? 11
      : state.enemyStance === 'spike_counter'
        ? state.floor >= 3
          ? 10
          : 8
        : 0;
  return { dmg, reflect, firewallBlocked: false };
}

function slotFormulaLabel(slot: GambitSlot, state: GambitRunState): string {
  const fireBonus = (state.relics.includes('solar_ember') ? 2 : 0) + state.skulls * 2;
  switch (slot.id) {
    case 'firebrand':
      return `x+${4 + fireBonus} (EVEN:2x+3)`;
    case 'buckler':
      return 'x+4 SHIELD';
    case 'coin_amp':
      return 'FLIP 2x NEXT';
    case 'jam':
      return 'SHATTER & JAM';
    case 'odd_fang':
      return '2x+4 & +HP';
  }
}

function slotLivePill(slot: GambitSlot, state: GambitRunState, selectedDie: GambitDie | undefined): string {
  if (!selectedDie || selectedDie.used) return '> PLAY DIE';
  const eff = state.coinAmpActive ? selectedDie.value * 2 : selectedDie.value;
  switch (slot.id) {
    case 'firebrand': {
      const calc = computeFirebrandDmg(selectedDie.value, state, state.coinAmpActive);
      if (calc.firewallBlocked) return '! BLOCKED (0 DMG)';
      if (calc.reflect > 0) return `! HIT ${calc.dmg} (-${calc.reflect}HP)`;
      return `> HIT ${calc.dmg} DMG`;
    }
    case 'buckler':
      return `> +${eff + 4} SHIELD`;
    case 'coin_amp': {
      const spark = state.curses.includes('Tails hits -4 HP') ? 7 : 5;
      return `> FLIP 2x (TAILS -${spark})`;
    }
    case 'jam':
      return `> BREAK & JAM ${eff}`;
    case 'odd_fang': {
      const reflect =
        state.enemyStance === 'mirror_core'
          ? 11
          : state.enemyStance === 'spike_counter'
            ? state.floor >= 3
              ? 10
              : 8
            : 0;
      const dmg = Math.round((eff * 2 + 4) * (state.relics.includes('void_spark') ? 1.2 : 1));
      return reflect > 0 ? `! HIT ${dmg} (-${reflect}HP)` : `> DRAIN ${dmg} DMG`;
    }
  }
}

function updateEnemyStance(state: GambitRunState): void {
  if (state.enemyId === 'sentinel') {
    state.enemyStance = state.enemyTurn % 2 === 0 ? 'spike_counter' : 'none';
  } else if (state.enemyId === 'warden') {
    state.enemyStance = state.enemyTurn % 2 === 1 ? 'spike_counter' : 'shield_breach';
  } else if (state.enemyId === 'mimic') {
    state.enemyStance = state.enemyTurn % 2 === 1 ? 'spike_counter' : 'none';
  } else if (state.enemyId === 'dragon') {
    state.enemyStance = state.bossPhase2
      ? state.enemyTurn % 2 === 1
        ? 'mirror_core'
        : 'shield_breach'
      : state.enemyTurn % 2 === 0
        ? 'spike_counter'
        : 'none';
  } else {
    state.enemyStance = 'none';
  }
}

function autoPickSelectedDie(dice: GambitDie[], slots?: GambitSlot[], relics: string[] = []): number {
  if (slots) {
    const playable = dice.findIndex(
      (d) =>
        !d.used &&
        slots.some((s) => !s.used && !s.locked && slotRuleMatches(d.value, s, relics)),
    );
    if (playable !== -1) return playable;
  }
  return dice.findIndex((d) => !d.used);
}

function rollCombatPool(state: GambitRunState): string {
  let burnDmg = 0;
  let voidCrit = 0;
  state.rolledDice = state.dicePoolSpecs.map((spec, idx) => {
    let val = 1 + Math.floor(nextUnit(state, idx * 31) * spec.sides);
    if (idx === 0 && state.relics.includes('loaded_pip')) {
      val = Math.min(spec.sides, val + 2);
    }
    if (spec.cursed && val === 1) {
      burnDmg += 4;
    } else if (spec.cursed && val >= spec.sides) {
      voidCrit += 5;
      val += 2;
    }
    return { sides: spec.sides, value: val, used: false, cursed: spec.cursed };
  });

  for (const s of state.slots) {
    s.used = false;
  }
  state.selectedDieIndex = autoPickSelectedDie(state.rolledDice, state.slots, state.relics);

  const notes: string[] = [];
  if (burnDmg > 0) {
    state.hp = Math.max(0, state.hp - burnDmg);
    notes.push(`Cursed d10 rolled 1 (-${burnDmg} HP)`);
    if (state.hp <= 0) {
      state.dead = true;
      state.finished = true;
      state.phase = 'autopsy';
    }
  }
  if (voidCrit > 0 && !state.dead) {
    state.enemyHp = Math.max(0, state.enemyHp - voidCrit);
    notes.push(`Void Crit +${voidCrit} DMG`);
  }
  return notes.join(' • ');
}

function enterCombatNode(state: GambitRunState, kind: 'combat' | 'mimic' | 'boss'): void {
  state.phase = 'combat';
  state.unlockToast = null;
  state.shield = 0;
  state.coinAmpActive = false;
  state.enemyTurn = 1;
  state.bossPhase2 = false;
  state.dampenerBroken = state.relics.includes('void_spark');
  state.enemyPeek = null;
  for (const s of state.slots) {
    s.locked = false;
  }
  const enemyCurseDmg = state.curses.includes('Enemies +1 DMG') ? 1 : 0;

  if (kind === 'boss') {
    state.enemyId = 'dragon';
    state.enemyName = 'GLITCH WYRM';
    state.enemyMaxHp = 82 + state.skulls * 10;
    state.enemyHp = state.enemyMaxHp;
    state.enemyThreatDmg = 18 + state.skulls * 2 + enemyCurseDmg;
    const extraLive = state.bossMutator === 'loaded_barrel' || state.activeJevMutations.includes('rigged_edge') ? 2 : 0;
    state.enemyChambers = buildChambers(state, 3 + extraLive, 1);
    state.enemyChamberIdx = 0;
    state.dampenerActive = state.bossMutator === 'anti_even' || state.activeJevMutations.includes('even_dampener');
  } else if (kind === 'mimic') {
    state.enemyId = 'mimic';
    state.enemyName = 'VAULT MIMIC';
    state.enemyMaxHp = 48 + state.floor * 4;
    state.enemyHp = state.enemyMaxHp;
    state.enemyThreatDmg = 15 + Math.floor(state.floor / 2) + enemyCurseDmg;
    state.enemyChambers = buildChambers(state, 2, 1);
    state.enemyChamberIdx = 0;
    state.dampenerActive = false;
  } else if (state.floor <= 1) {
    state.enemyId = 'sentinel';
    state.enemyName = 'VOLT SENTINEL';
    state.enemyMaxHp = 35;
    state.enemyHp = 35;
    state.enemyThreatDmg = 12 + enemyCurseDmg;
    state.enemyChambers = buildChambers(state, 2, 1);
    state.enemyChamberIdx = 0;
    state.dampenerActive = false;
  } else {
    state.enemyId = 'warden';
    state.enemyName = 'CHRONO WARDEN';
    state.enemyMaxHp = 52 + state.skulls * 6;
    state.enemyHp = state.enemyMaxHp;
    state.enemyThreatDmg = 16 + state.skulls + enemyCurseDmg;
    state.enemyChambers = buildChambers(state, 3, 1);
    state.enemyChamberIdx = 0;
    state.dampenerActive = state.slotBias.even >= 3;
    if (state.dampenerActive && !state.activeJevMutations.includes('even_dampener')) {
      state.activeJevMutations.push('even_dampener');
      state.jevMutationsTriggered += 1;
    }
  }

  updateEnemyStance(state);
  if (state.relics.includes('solar_ember')) {
    state.enemyPeek = state.enemyChambers[0] ?? null;
  }
  const rollMsg = rollCombatPool(state);
  state.lastFeedback = rollMsg
    ? `${state.enemyName} engaged! ${rollMsg}`
    : `${state.enemyName} (${state.enemyHp} HP) blocks your path!`;
}

function generateFloorDoors(state: GambitRunState): GambitFloorDoor[] {
  const candidates: Array<{ kind: GambitNodeKind; title: string; hint: string }> = [
    { kind: 'wager', title: "DEALER'S SHELL TABLE", hint: 'Risk vs Blank/Live rack' },
    { kind: 'shrine', title: 'ARCANA SHRINE', hint: 'Bind 1 of 3 Tarot pacts' },
    { kind: 'market', title: 'GOBLIN COIN BOOTH', hint: '1 Flip & Gear Upgrades' },
    { kind: 'skull', title: 'BLOOD SKULL GATE', hint: '-6 Max HP for Cursed d10' },
    { kind: 'mimic', title: 'CURSED CHEST VAULT', hint: 'Fight Mimic for Relic +65g' },
  ];
  const pool = [...candidates];
  const doors: GambitFloorDoor[] = [];
  for (let i = 0; i < 3 && pool.length > 0; i++) {
    const idx = Math.floor(nextUnit(state, 400 + i * 29) * pool.length) % pool.length;
    const [picked] = pool.splice(idx, 1);
    doors.push({ id: `f${state.floor + 1}_${picked.kind}`, ...picked });
  }
  return doors;
}

const RELIC_DROP_ORDER = ['solar_ember', 'iron_buckler', 'loaded_pip', 'mirror_coin', 'void_spark'] as const;

function completeEnemyKill(state: GambitRunState, nowMs: number, extraNote = ''): void {
  const loot = state.enemyId === 'mimic' ? 65 : 26 + state.floor * 8;
  state.gold += loot;
  let relicSuffix = '';
  if (state.enemyId === 'mimic') {
    for (const r of RELIC_DROP_ORDER) {
      if (!state.relics.includes(r)) {
        state.relics.push(r);
        if (r === 'iron_buckler') {
          state.maxHp += 6;
          state.hp += 6;
          const buck = state.slots.find((s) => s.id === 'buckler');
          if (buck) buck.name = 'IRON BUCKLER';
        } else if (r === 'void_spark') {
          state.dampenerBroken = true;
        }
        relicSuffix = ` + ${r.replace('_', ' ').toUpperCase()}`;
        break;
      }
    }
  }
  state.unlockToast = {
    title: `${state.enemyName} SLAIN!`,
    subtitle: `+${loot}g${relicSuffix} collected`,
    untilMs: nowMs + 2400,
  };
  ingestGambitJevDecision(state, synthesizeOfflineGambitJev(state));
  const prefix = extraNote ? `${extraNote} ` : '';
  advanceFloorProgression(state, `${prefix}${state.enemyName} defeated (+${loot}g${relicSuffix})!`);
}

function advanceFloorProgression(state: GambitRunState, note: string): void {
  if (state.dead || state.finished) return;
  if (state.floor >= state.maxFloors) {
    state.won = true;
    state.finished = true;
    state.phase = 'autopsy';
    state.gold += 150;
    state.lastFeedback = `${note} GLITCH WYRM VANQUISHED!`;
    return;
  }

  state.floor += 1;
  if (state.floor === 1) {
    enterCombatNode(state, 'combat');
  } else if (state.floor === 3) {
    enterCombatNode(state, nextUnit(state, 77) < 0.45 ? 'mimic' : 'combat');
  } else if (state.floor === 5) {
    enterCombatNode(state, 'boss');
  } else {
    state.phase = 'map';
    state.floorDoors = generateFloorDoors(state);
    if (state.floor === 4) {
      state.bossMutator =
        state.slotBias.even >= state.slotBias.le4 && state.slotBias.even >= 3
          ? 'anti_even'
          : state.slotBias.le4 >= 3
            ? 'shield_siphon'
            : 'loaded_barrel';
      state.jevMutationsTriggered += 1;
    }
    state.lastFeedback = `${note} Choose a Floor ${state.floor}/5 chamber:`;
  }
}

export function createInitialGambitRun(seed = 2026): GambitRunState {
  const state: GambitRunState = {
    seed,
    nonce: 1,
    floor: 0,
    maxFloors: 5,
    phase: 'opener',
    hp: 38,
    maxHp: 38,
    shield: 0,
    gold: 40,
    skulls: 0,
    turns: 0,
    finished: false,
    won: false,
    dead: false,
    relics: [],
    curses: [],
    dicePoolSpecs: [{ sides: 6 }, { sides: 6 }, { sides: 6 }],
    rolledDice: [],
    selectedDieIndex: 0,
    slots: [
      { id: 'firebrand', name: 'FIREBRAND', rule: 'any', used: false, locked: false, tone: 'warning' },
      { id: 'buckler', name: 'BUCKLER', rule: 'le4', used: false, locked: false, tone: 'info' },
      { id: 'coin_amp', name: 'COIN AMP', rule: 'any', used: false, locked: false, tone: 'accent' },
      { id: 'jam', name: 'JAM / BREAK', rule: 'ge5', used: false, locked: false, tone: 'danger' },
    ],
    coinAmpActive: false,
    lastCoinResult: [{ face: 'heads', label: 'CROWN' }],
    coinStreak: 0,
    enemyId: 'sentinel',
    enemyName: 'VOLT SENTINEL',
    enemyHp: 34,
    enemyMaxHp: 34,
    enemyThreatDmg: 11,
    enemyChambers: ['live', 'blank', 'blank'],
    enemyChamberIdx: 0,
    enemyPeek: null,
    enemyStance: 'none',
    enemyTurn: 1,
    bossPhase2: false,
    bossMutator: 'none',
    dampenerActive: false,
    dampenerBroken: false,
    wagerChambers: ['live', 'blank', 'blank'],
    wagerIdx: 0,
    wagerShotsLeft: 2,
    wagerPot: 45,
    wagerPeek: null,
    openerCards: OPENER_CARDS.map((c) => ({ ...c, reversed: false })),
    shrineCards: [],
    floorDoors: [],
    marketCoinUsed: false,
    marketBought: [],
    slotBias: { even: 0, le4: 0, any: 0, ge5: 0, odd: 0 },
    greedScore: 0,
    activeJevMutations: [],
    jevChain: [],
    jevMutationsTriggered: 0,
    lastFeedback: 'Claim 1 Opening Arcana Pact to launch Floor 1!',
    unlockToast: null,
  };
  return state;
}

export function buildGambitJevPayload(state: GambitRunState, lastVerb: string): {
  state: Record<string, unknown>;
  questions: Record<string, { type: 'choice' | 'score' | 'noul'; instructions: string; criteria?: Record<string, string>; levels?: string[] }>;
} {
  return {
    state: {
      floor: state.floor,
      phase: state.phase,
      lastVerb,
      hp: state.hp,
      maxHp: state.maxHp,
      gold: state.gold,
      skulls: state.skulls,
      relics: state.relics,
      slotBias: state.slotBias,
      greedScore: state.greedScore,
      previousJevChain: state.jevChain.slice(-5),
    },
    questions: {
      mutation: {
        type: 'choice',
        instructions: 'Choose which Jev dungeon mutation counters the hero build next.',
        criteria: {
          none: 'No mutation yet',
          even_dampener: 'Player relies heavily on EVEN Firebrand strikes',
          pierce_shell: 'Player turtling with Buckler <=3 shields',
          rigged_edge: 'High greed / coin doubling / skull escalation',
          blood_reverie: 'High skulls / drain builds prompting cursed Tarot',
        },
      },
      escalation: {
        type: 'score',
        instructions: 'Rate dungeon escalation intensity from 0 (calm) to 3 (relentless).',
        levels: ['calm', 'stirring', 'volatile', 'relentless'],
      },
      reverse_next: {
        type: 'noul',
        instructions: 'Should the next Tarot shrine reverse high-stakes cards?',
      },
    },
  };
}

export function synthesizeOfflineGambitJev(state: GambitRunState): Record<string, JevQuestionAnswer> {
  let mutation: JevMutationId | 'none' = 'none';
  if (state.slotBias.even >= 3) mutation = 'even_dampener';
  else if (state.slotBias.le4 >= 3) mutation = 'pierce_shell';
  else if (state.greedScore >= 3 || state.slotBias.any >= 3) mutation = 'rigged_edge';
  else if (state.skulls >= 1 || state.slotBias.odd >= 2) mutation = 'blood_reverie';

  const escalation = Math.min(3, state.skulls + Math.floor(state.greedScore / 2));
  const revProb = Math.min(0.85, 0.2 + state.skulls * 0.25 + state.greedScore * 0.08);
  return {
    mutation: { type: 'choice', choice: mutation, confidence: 0.74 },
    escalation: { type: 'score', score: escalation, confidence: 0.7 },
    reverse_next: { type: 'noul', noul: revProb, confidence: revProb },
  };
}

export function ingestGambitJevDecision(
  state: GambitRunState,
  answers: Record<string, JevQuestionAnswer>,
): void {
  const mutRaw = answers.mutation?.choice;
  const mut: JevMutationId | 'none' =
    mutRaw === 'even_dampener' ||
    mutRaw === 'pierce_shell' ||
    mutRaw === 'rigged_edge' ||
    mutRaw === 'blood_reverie'
      ? mutRaw
      : 'none';
  const esc = typeof answers.escalation?.score === 'number' ? answers.escalation.score : state.skulls;

  if (mut !== 'none' && !state.activeJevMutations.includes(mut)) {
    state.activeJevMutations.push(mut);
    state.jevMutationsTriggered += 1;
  }

  state.jevChain.push({
    turn: state.turns,
    phase: state.phase,
    slotBias: { ...state.slotBias },
    greedScore: state.greedScore,
    mutation: mut,
    escalation: Number(esc.toFixed(2)),
  });
  if (state.jevChain.length > 5) state.jevChain.shift();
}

export function getLegalGambitActions(state: GambitRunState): GambitAction[] {
  if (state.finished) {
    return [{ verb: 'new_run', target: 'run', payload: 'reset', label: 'PLAY NEW RUN' }];
  }
  switch (state.phase) {
    case 'opener':
      return state.openerCards.map((c) => ({
        verb: 'opener_pick',
        target: c.id,
        payload: c.reversed ? 'reversed' : 'upright',
        label: c.name,
      }));
    case 'map':
      return state.floorDoors.map((d) => ({
        verb: 'map_pick',
        target: d.kind,
        payload: d.id,
        label: d.title,
      }));
    case 'combat': {
      const acts: GambitAction[] = [];
      const die = state.rolledDice[state.selectedDieIndex];
      if (die && !die.used) {
        for (const s of state.slots) {
          if (!s.used && !s.locked && slotRuleMatches(die.value, s, state.relics)) {
            acts.push({
              verb: 'slot_use',
              target: s.id,
              payload: String(state.selectedDieIndex),
              label: `${s.name} <- d${die.sides}=${die.value}`,
            });
          }
        }
      }
      for (let i = 0; i < state.rolledDice.length; i++) {
        if (!state.rolledDice[i].used && i !== state.selectedDieIndex) {
          acts.push({
            verb: 'dice_select',
            target: String(i),
            payload: String(state.rolledDice[i].value),
            label: `SELECT DIE ${i + 1}`,
          });
        }
      }
      acts.push({ verb: 'end_turn', target: 'combat', payload: 'fire', label: 'END TURN' });
      return acts;
    }
    case 'wager': {
      const acts: GambitAction[] = [
        { verb: 'wager_dealer', target: 'wager', payload: 'dealer', label: 'FIRE AT DEALER' },
        { verb: 'wager_self', target: 'wager', payload: 'self', label: 'FIRE AT SELF (2x)' },
      ];
      if (state.gold >= 15 && state.wagerPeek === null) {
        acts.push({ verb: 'wager_peek', target: 'wager', payload: 'peek', label: 'PEEK SHELL (15g)' });
      }
      return acts;
    }
    case 'shrine':
      return [
        ...state.shrineCards.map((c) => ({
          verb: 'shrine_pick',
          target: c.id,
          payload: c.reversed ? 'reversed' : 'upright',
          label: c.name,
        })),
        { verb: 'shrine_skip', target: 'shrine', payload: 'skip', label: 'LEAVE SHRINE' },
      ];
    case 'market': {
      const acts: GambitAction[] = [];
      if (!state.marketCoinUsed) {
        acts.push({ verb: 'market_coin', target: 'market', payload: 'flip', label: 'FLIP FORTUNE COIN' });
      }
      if (state.gold >= 38 && state.dicePoolSpecs.length < 5 && !state.marketBought.includes('extra_d8')) {
        acts.push({ verb: 'market_buy', target: 'extra_d8', payload: '38', label: 'BUY d8 DIE (38g)' });
      }
      if (state.gold >= 32 && !state.marketBought.includes('odd_fang') && !state.slots.some((s) => s.id === 'odd_fang')) {
        acts.push({ verb: 'market_buy', target: 'odd_fang', payload: '32', label: 'DRAIN FANG [ODD] (32g)' });
      }
      if (state.gold >= 22 && state.hp < state.maxHp && !state.marketBought.includes('tonic')) {
        acts.push({ verb: 'market_buy', target: 'tonic', payload: '22', label: 'VITAL TONIC +20HP (22g)' });
      }
      acts.push({ verb: 'market_leave', target: 'market', payload: 'leave', label: 'CONTINUE RUN' });
      return acts;
    }
    case 'skull':
    default:
      return [
        { verb: 'skull_push', target: 'skull', payload: 'push', label: 'PUSH SKULL (-6 MAX HP)' },
        { verb: 'skull_cashout', target: 'skull', payload: 'cashout', label: 'MEND & CASHOUT (+22 HP)' },
      ];
  }
}

export function applyGambitAction(
  state: GambitRunState,
  verbRaw: string,
  targetRaw: string,
  payloadRaw: string,
  nowMs = Date.now(),
): { handled: boolean; feedback: string; sfx: 'coin' | 'hit' | 'fanfare' | 'confirm'; phaseChanged: boolean } {
  const verb = verbRaw.trim().toLowerCase();
  const target = targetRaw.trim().toLowerCase();
  const payload = payloadRaw.trim().toLowerCase();
  const prevPhase = state.phase;

  if (verb === 'new_run' || verb === 'new-game') {
    const fresh = createInitialGambitRun(state.seed + state.nonce + 17);
    Object.assign(state, fresh);
    state.unlockToast = { title: 'NEW GAMBIT STARTED', subtitle: 'Draft your Opening Pact!', untilMs: nowMs + 2600 };
    return { handled: true, feedback: fresh.lastFeedback, sfx: 'fanfare', phaseChanged: true };
  }

  if (state.finished) {
    return { handled: true, feedback: 'Run ended — tap PLAY NEW RUN to try again.', sfx: 'confirm', phaseChanged: false };
  }

  state.turns += 1;

  if (state.phase === 'opener' && verb === 'opener_pick') {
    const card = state.openerCards.find((c) => c.id === target) ?? state.openerCards[0];
    if (!state.relics.includes(card.id)) state.relics.push(card.id);
    if (card.id === 'iron_buckler') {
      state.maxHp += 6;
      state.hp += 6;
      const buck = state.slots.find((s) => s.id === 'buckler');
      if (buck) buck.name = 'IRON BUCKLER';
    }
    advanceFloorProgression(state, `Bound ${card.name}!`);
    ingestGambitJevDecision(state, synthesizeOfflineGambitJev(state));
    return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: state.phase !== prevPhase };
  }

  if (state.phase === 'map' && verb === 'map_pick') {
    const chosen = target as GambitNodeKind;
    if (
      chosen !== 'mimic' &&
      chosen !== 'combat' &&
      chosen !== 'boss' &&
      chosen !== 'wager' &&
      chosen !== 'shrine' &&
      chosen !== 'market' &&
      chosen !== 'skull'
    ) {
      return { handled: false, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
    }
    state.unlockToast = null;
    if (chosen === 'mimic' || chosen === 'combat' || chosen === 'boss') {
      enterCombatNode(state, chosen === 'boss' ? 'boss' : chosen === 'mimic' ? 'mimic' : 'combat');
    } else if (chosen === 'wager') {
      state.phase = 'wager';
      const extraLive = state.activeJevMutations.includes('rigged_edge') ? 1 : 0;
      state.wagerChambers = buildChambers(state, 1 + extraLive, 2);
      state.wagerIdx = 0;
      state.wagerShotsLeft = 2;
      state.wagerPot = 45 + state.floor * 10;
      state.wagerPeek = state.relics.includes('solar_ember') ? (state.wagerChambers[0] ?? null) : null;
      state.lastFeedback = 'Dealer loaded the shells. Fire at Dealer, or shoot Self on a Blank for 2x!';
    } else if (chosen === 'shrine') {
      state.phase = 'shrine';
      const pool = SHRINE_POOL.filter(
        (c) =>
          !(c.id === 'odd_fang_pact' && state.slots.some((s) => s.id === 'odd_fang')) &&
          !state.relics.includes(c.id),
      );
      const src = pool.length >= 3 ? pool : SHRINE_POOL;
      const copy = [...src];
      state.shrineCards = [];
      const jev = synthesizeOfflineGambitJev(state);
      const revOdds = jev.reverse_next?.noul ?? 0.25;
      for (let i = 0; i < 3 && copy.length > 0; i++) {
        const idx = Math.floor(nextUnit(state, i * 43) * copy.length) % copy.length;
        const [picked] = copy.splice(idx, 1);
        state.shrineCards.push({ ...picked, reversed: nextUnit(state, i * 61) < revOdds });
      }
      state.lastFeedback = 'Choose 1 Shrine Pact (Reversed cards give extra power with a price).';
    } else if (chosen === 'market') {
      state.phase = 'market';
      state.marketCoinUsed = false;
      state.marketBought = [];
      state.lastFeedback = 'Grix offers 1 Fortune Coin wager plus upgrades.';
    } else if (chosen === 'skull') {
      state.phase = 'skull';
      state.lastFeedback = 'Push deeper for +65g & Cursed d10 (-6 Max HP), or Mend +22 HP.';
    }
    return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: state.phase !== prevPhase };
  }

  if (state.phase === 'combat') {
    if (verb === 'dice_select') {
      const idx = Number.parseInt(target, 10);
      if (Number.isFinite(idx) && state.rolledDice[idx] && !state.rolledDice[idx].used) {
        state.selectedDieIndex = idx;
        state.turns -= 1; // Free UI selection, no turn cost
        state.lastFeedback = `Selected Die ${idx + 1} (d${state.rolledDice[idx].sides}=${state.rolledDice[idx].value}). Tap a highlighted slot!`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
    }

    if (verb === 'slot_use') {
      const dieIdx = payload !== '' && Number.isFinite(Number(payload)) ? Number(payload) : state.selectedDieIndex;
      const die = state.rolledDice[dieIdx];
      const slot = state.slots.find((s) => s.id === target);
      if (die && !die.used && slot && !slot.used && slotRuleMatches(die.value, slot, state.relics)) {
        die.used = true;
        slot.used = true;
        if (slot.id === 'firebrand' && die.value % 2 === 0) state.slotBias.even += 1;
        else state.slotBias[slot.rule] += 1;
        state.selectedDieIndex = autoPickSelectedDie(state.rolledDice, state.slots, state.relics);

        const hadAmp = state.coinAmpActive;
        const effVal = hadAmp ? die.value * 2 : die.value;
        state.coinAmpActive = false;

        if (slot.id === 'firebrand') {
          const calc = computeFirebrandDmg(die.value, state, hadAmp);
          state.enemyHp = Math.max(0, state.enemyHp - calc.dmg);
          if (calc.reflect > 0) {
            state.hp = Math.max(0, state.hp - calc.reflect);
          }
          state.lastFeedback = calc.firewallBlocked
            ? 'ANTI-EVEN FIREWALL blocked Even Firebrand (0 DMG)! Break with [>=5] Jam!'
            : calc.reflect > 0
              ? `FIREBRAND hit ${calc.dmg} DMG — REFLECTED ${calc.reflect} HP!`
              : `FIREBRAND dealt ${calc.dmg} DMG!`;
        } else if (slot.id === 'buckler') {
          const sh = effVal + 4;
          state.shield += sh;
          state.lastFeedback = `BUCKLER raised +${sh} Shield!`;
        } else if (slot.id === 'coin_amp') {
          const roll = nextUnit(state, 91);
          const headOdds = state.relics.includes('mirror_coin') ? 0.75 : 0.62;
          const edgeOdds = state.relics.includes('gold_magnet') ? 0.2 : 0.12;
          if (roll < edgeOdds) {
            state.coinAmpActive = true;
            state.gold += 15;
            state.coinStreak += 1;
            state.lastCoinResult = [{ face: 'edge', label: 'GLITCH!' }];
            state.lastFeedback = 'COIN AMP landed EDGE! Next die 2x +15g!';
          } else if (roll < edgeOdds + headOdds) {
            state.coinAmpActive = true;
            state.coinStreak += 1;
            state.lastCoinResult = [{ face: 'heads', label: 'CROWN' }];
            if (state.relics.includes('mirror_coin')) state.shield += 4;
            state.lastFeedback = state.relics.includes('mirror_coin')
              ? 'COIN AMP HEADS (+4 Shield)! Next die hits 2x (persists across turns)!'
              : 'COIN AMP hit HEADS! Next die hits 2x (persists across turns)!';
          } else {
            state.coinStreak = 0;
            const spark = state.curses.includes('Tails hits -4 HP') ? 7 : 5;
            state.hp = Math.max(0, state.hp - spark);
            state.lastCoinResult = [{ face: 'tails', label: 'SKULL' }];
            state.lastFeedback = `COIN AMP TAILS (-${spark} HP spark)!`;
          }
        } else if (slot.id === 'jam') {
          const hadStance = state.enemyStance !== 'none' || (state.dampenerActive && !state.dampenerBroken);
          let ejected = false;
          if (!hadStance) {
            const idxLive = state.enemyChambers.indexOf('live', state.enemyChamberIdx);
            if (idxLive !== -1) {
              state.enemyChambers[idxLive] = 'blank';
              ejected = true;
            }
          }
          state.enemyStance = 'none';
          state.dampenerBroken = true;
          state.enemyHp = Math.max(0, state.enemyHp - effVal);
          state.lastFeedback = hadStance
            ? `SHATTERED enemy stance + ${effVal} DMG!`
            : `JAMMED chamber (${ejected ? '1 LIVE -> BLANK' : 'No Live'}) + ${effVal} DMG!`;
        } else if (slot.id === 'odd_fang') {
          state.dampenerBroken = true;
          let dmg = effVal * 2 + 4;
          if (state.relics.includes('void_spark')) dmg = Math.round(dmg * 1.2);
          const reflect =
            state.enemyStance === 'mirror_core'
              ? 11
              : state.enemyStance === 'spike_counter'
                ? state.floor >= 3
                  ? 10
                  : 8
                : 0;
          const heal = Math.min(state.maxHp - state.hp, Math.min(5, effVal));
          state.hp += heal;
          if (reflect > 0) state.hp = Math.max(0, state.hp - reflect);
          state.enemyHp = Math.max(0, state.enemyHp - dmg);
          state.lastFeedback =
            reflect > 0
              ? `DRAIN FANG dealt ${dmg}, healed +${heal} — REFLECTED ${reflect} HP!`
              : `DRAIN FANG dealt ${dmg} DMG & drained +${heal} HP!`;
        }

        if (state.hp <= 0) {
          state.dead = true;
          state.finished = true;
          state.phase = 'autopsy';
          return { handled: true, feedback: state.lastFeedback, sfx: 'hit', phaseChanged: true };
        }

        if (state.enemyHp <= 0) {
          completeEnemyKill(state, nowMs);
          return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: state.phase !== prevPhase };
        }

        if (state.enemyId === 'dragon' && !state.bossPhase2 && state.enemyHp <= Math.floor(state.enemyMaxHp * 0.5)) {
          state.bossPhase2 = true;
          state.enemyThreatDmg = Math.max(state.enemyThreatDmg, 20);
          state.enemyStance = 'mirror_core';
          state.unlockToast = {
            title: 'GLITCH WYRM ENRAGED!',
            subtitle: 'Phase 2: Mirror Core & 20 DMG!',
            untilMs: nowMs + 2400,
          };
        }
        return { handled: true, feedback: state.lastFeedback, sfx: 'hit', phaseChanged: false };
      }

      if (slot && !slot.used && !slot.locked) {
        state.turns -= 1; // Mismatch tap is free UX guidance
        const ruleTxt = slot.id === 'buckler' && state.relics.includes('iron_buckler') ? '[<=5]' : slot.rule === 'le4' ? '[<=4]' : slot.rule === 'ge5' ? '[>=5]' : `[${slot.rule.toUpperCase()}]`;
        const valNote = die && !die.used ? `d${die.sides}=${die.value}` : 'none';
        state.lastFeedback = `Mismatch: ${slot.name} requires ${ruleTxt}, selected ${valNote}.`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
    }

    if (verb === 'end_turn') {
      const shell = state.enemyChambers[state.enemyChamberIdx] ?? 'blank';
      state.enemyChamberIdx += 1;
      if (state.enemyChamberIdx >= state.enemyChambers.length) {
        const extra = state.bossMutator === 'loaded_barrel' || (state.activeJevMutations.includes('rigged_edge') && state.enemyId === 'dragon') ? 1 : 0;
        state.enemyChambers = buildChambers(state, 2 + extra, 1);
        state.enemyChamberIdx = 0;
      }
      state.enemyPeek = state.relics.includes('solar_ember') ? (state.enemyChambers[state.enemyChamberIdx] ?? null) : null;

      if (shell === 'live') {
        let siphonNote = '';
        if (state.enemyId === 'dragon' && state.bossMutator === 'shield_siphon' && state.shield > 0) {
          const stolen = Math.min(state.shield, Math.ceil(state.shield * 0.5));
          const heal = Math.min(8, stolen);
          state.shield -= stolen;
          state.enemyHp = Math.min(state.enemyMaxHp, state.enemyHp + heal);
          siphonNote = ` Siphoned ${stolen} Shield (+${heal} HP)!`;
        }
        const piercePct = state.enemyStance === 'shield_breach' ? 0.6 : state.activeJevMutations.includes('pierce_shell') ? 0.25 : 0;
        const pierce = Math.floor(state.enemyThreatDmg * piercePct);
        const shieldable = state.enemyThreatDmg - pierce;
        const blocked = Math.min(state.shield, shieldable);
        const take = pierce + (shieldable - blocked);
        state.shield = Math.floor(Math.max(0, state.shield - shieldable) / 2);
        state.hp = Math.max(0, state.hp - take);
        if (state.hp <= 0) {
          state.dead = true;
          state.finished = true;
          state.phase = 'autopsy';
          state.lastFeedback = `${state.enemyName} fired LIVE shell (${take} HP) — HERO FELL!`;
          return { handled: true, feedback: state.lastFeedback, sfx: 'hit', phaseChanged: true };
        }
        state.enemyThreatDmg = Math.min(26, state.enemyThreatDmg + 1);
        state.enemyTurn += 1;
        updateEnemyStance(state);
        const rollMsg = rollCombatPool(state);
        if (state.enemyHp <= 0 && !state.dead && !state.finished) {
          completeEnemyKill(state, nowMs, rollMsg);
          return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: state.phase !== prevPhase };
        }
        state.lastFeedback = `${state.enemyName} fired LIVE! Blocked ${blocked}, took ${take} HP.${siphonNote}${rollMsg ? ` ${rollMsg}` : ''}`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'hit', phaseChanged: state.phase !== prevPhase };
      }

      state.shield = Math.floor(state.shield / 2);
      state.enemyTurn += 1;
      updateEnemyStance(state);
      const rollMsg = rollCombatPool(state);
      if (state.enemyHp <= 0 && !state.dead && !state.finished) {
        completeEnemyKill(state, nowMs, rollMsg);
        return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: state.phase !== prevPhase };
      }
      state.lastFeedback = `${state.enemyName} clicked a BLANK shell (0 DMG)!${rollMsg ? ` ${rollMsg}` : ''}`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: state.phase !== prevPhase };
    }
  }

  if (state.phase === 'wager') {
    if (verb === 'wager_peek') {
      if (state.wagerPeek !== null) {
        state.turns -= 1;
        state.lastFeedback = `Already peeked: ${state.wagerPeek.toUpperCase()} next!`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
      if (state.gold < 15) {
        state.turns -= 1;
        state.lastFeedback = 'Need 15g to Peek the next shell.';
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
      state.gold -= 15;
      state.wagerPeek = state.wagerChambers[state.wagerIdx] ?? 'blank';
      state.lastFeedback = `Peeked next shell: ${state.wagerPeek.toUpperCase()}!`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
    }
    if (verb === 'wager_dealer' || verb === 'wager_self') {
      const shell = state.wagerChambers[state.wagerIdx] ?? 'blank';
      state.wagerIdx += 1;
      state.wagerShotsLeft -= 1;
      state.wagerPeek = null;
      let msg = '';
      if (verb === 'wager_self') {
        if (shell === 'blank') {
          const win = state.wagerPot * 2;
          state.gold += win;
          state.greedScore += 1;
          msg = `Self shot BLANK! Stole +${win}g!`;
        } else {
          state.hp = Math.max(0, state.hp - 12);
          state.greedScore = Math.max(0, state.greedScore - 1);
          msg = 'Self shot LIVE! Took 12 DMG!';
        }
      } else {
        if (shell === 'live') {
          state.gold += state.wagerPot;
          msg = `Shot Dealer LIVE! Won +${state.wagerPot}g!`;
        } else {
          state.hp = Math.max(0, state.hp - 9);
          msg = 'Clicked BLANK — Dealer countered for 9 DMG!';
        }
      }
      if (state.hp <= 0) {
        state.dead = true;
        state.finished = true;
        state.phase = 'autopsy';
        state.lastFeedback = `${msg} Hero fell at the Table!`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'hit', phaseChanged: true };
      }
      if (state.wagerShotsLeft <= 0 || state.wagerIdx >= state.wagerChambers.length) {
        ingestGambitJevDecision(state, synthesizeOfflineGambitJev(state));
        advanceFloorProgression(state, msg);
        return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: true };
      }
      state.lastFeedback = `${msg} (${state.wagerShotsLeft} shot left)`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: false };
    }
  }

  if (state.phase === 'shrine') {
    if (verb === 'shrine_pick') {
      const card = state.shrineCards.find((c) => c.id === target) ?? state.shrineCards[0];
      const rev = payload === 'reversed' || Boolean(card.reversed);
      let msg = `Bound ${card.name}${rev ? ' [REV]' : ''}!`;
      if (card.id === 'odd_fang_pact' && !state.slots.some((s) => s.id === 'odd_fang')) {
        state.slots.push({ id: 'odd_fang', name: 'DRAIN FANG', rule: 'odd', used: false, locked: false, tone: 'danger' });
        if (rev) state.gold += 25;
      } else if (card.id === 'extra_d8_pact') {
        if (state.dicePoolSpecs.length < 5) state.dicePoolSpecs.push({ sides: 8 });
        if (rev) state.hp = Math.min(state.maxHp, state.hp + 10);
      } else if (card.id === 'vital_bloom') {
        state.hp = Math.min(state.maxHp, rev ? state.maxHp : state.hp + 22);
        state.gold += rev ? 50 : 30;
      } else if (card.id === 'gold_magnet') {
        if (!state.relics.includes('gold_magnet')) state.relics.push('gold_magnet');
        state.gold += rev ? 110 : 65;
        if (rev && state.dicePoolSpecs.length < 5) state.dicePoolSpecs.push({ sides: 10, cursed: true });
      } else if (card.id === 'mirror_coin') {
        if (!state.relics.includes('mirror_coin')) state.relics.push('mirror_coin');
      } else if (card.id === 'void_spark') {
        if (!state.relics.includes('void_spark')) state.relics.push('void_spark');
        if (rev && state.dicePoolSpecs.length < 5) state.dicePoolSpecs.push({ sides: 10, cursed: true });
      }

      if (rev) {
        state.curses.push(card.curse);
        if (card.curse.includes('Max HP')) {
          state.maxHp = Math.max(20, state.maxHp - 6);
          state.hp = Math.min(state.hp, state.maxHp);
        } else if (card.curse.includes('-8 HP')) {
          state.hp = Math.max(1, state.hp - 8);
        } else if (card.curse.includes('HP')) {
          state.hp = Math.max(1, state.hp - 6);
        }
        if (card.curse.includes('+1 Skull')) {
          state.skulls = Math.min(3, state.skulls + 1);
        }
        msg += ` (${card.curse})`;
      }
      advanceFloorProgression(state, msg);
      return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: true };
    }
    if (verb === 'shrine_skip') {
      advanceFloorProgression(state, 'Left Shrine untouched.');
      return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: true };
    }
  }

  if (state.phase === 'market') {
    if (verb === 'market_coin' && !state.marketCoinUsed) {
      state.marketCoinUsed = true;
      state.greedScore += 1;
      if (nextUnit(state, 103) < 0.58) {
        state.gold += 55;
        state.lastCoinResult = [{ face: 'heads', label: 'CROWN' }];
        state.lastFeedback = 'Fortune Coin hit HEADS! Won +55g!';
      } else {
        state.gold = Math.max(0, state.gold - 15);
        state.hp = Math.max(1, state.hp - 4);
        state.lastCoinResult = [{ face: 'tails', label: 'SKULL' }];
        state.lastFeedback = 'Fortune Coin TAILS — lost 15g & 4 HP.';
      }
      return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: false };
    }
    if (verb === 'market_buy') {
      const cost = Number.parseInt(payload, 10) || 35;
      if (state.marketBought.includes(target)) {
        state.lastFeedback = 'Already purchased this visit.';
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
      if (state.gold < cost) {
        state.lastFeedback = `Need ${cost}g to buy this item.`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
      }
      if (target === 'extra_d8') {
        if (state.dicePoolSpecs.length >= 5) {
          state.lastFeedback = 'Max 5 dice in pool reached.';
          return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
        }
        state.gold -= cost;
        state.marketBought.push(target);
        state.dicePoolSpecs.push({ sides: 8 });
        state.lastFeedback = 'Bought +1 d8 Die!';
        return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: false };
      }
      if (target === 'odd_fang') {
        if (state.slots.some((s) => s.id === 'odd_fang')) {
          state.lastFeedback = 'Drain Fang already equipped.';
          return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
        }
        state.gold -= cost;
        state.marketBought.push(target);
        state.slots.push({ id: 'odd_fang', name: 'DRAIN FANG', rule: 'odd', used: false, locked: false, tone: 'danger' });
        state.lastFeedback = 'Bought Drain Fang [ODD] slot!';
        return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: false };
      }
      if (target === 'tonic') {
        if (state.hp >= state.maxHp) {
          state.lastFeedback = 'Hero HP is already full.';
          return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
        }
        state.gold -= cost;
        state.marketBought.push(target);
        state.hp = Math.min(state.maxHp, state.hp + 20);
        state.lastFeedback = 'Drank Vital Tonic (+20 HP)!';
        return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: false };
      }
      state.lastFeedback = 'Unknown booth item.';
      return { handled: false, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
    }
    if (verb === 'market_leave') {
      advanceFloorProgression(state, 'Exited Coin Booth.');
      return { handled: true, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: true };
    }
  }

  if (state.phase === 'skull') {
    if (verb === 'skull_push') {
      state.skulls = Math.min(3, state.skulls + 1);
      state.greedScore += 2;
      state.maxHp = Math.max(20, state.maxHp - 6);
      state.hp = Math.min(state.hp, state.maxHp);
      state.gold += 65;
      if (state.dicePoolSpecs.length < 5) state.dicePoolSpecs.push({ sides: 10, cursed: true });
      ingestGambitJevDecision(state, synthesizeOfflineGambitJev(state));
      advanceFloorProgression(state, `Skull ${state.skulls}/3 (-6 Max HP, +65g + Cursed d10)!`);
      return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare', phaseChanged: true };
    }
    if (verb === 'skull_cashout') {
      state.hp = Math.min(state.maxHp, state.hp + 22);
      state.skulls = Math.max(0, state.skulls - 1);
      advanceFloorProgression(state, 'Mended +22 HP at Skull Gate!');
      return { handled: true, feedback: state.lastFeedback, sfx: 'coin', phaseChanged: true };
    }
  }

  return { handled: false, feedback: state.lastFeedback, sfx: 'confirm', phaseChanged: false };
}

function esc(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ');
}

export function buildGambitOpenUI(state: GambitRunState): string {
  if (state.phase === 'autopsy') {
    const title = state.won ? 'GLITCH WYRM VANQUISHED!' : 'SILICON GAMBIT OVER';
    const mutList: string[] = [...state.activeJevMutations];
    if (state.bossMutator !== 'none') mutList.push(state.bossMutator);
    const countersLabel = mutList.length > 0 ? mutList.join(', ') : `${state.jevMutationsTriggered}`;
    const summaryRows = [
      `{stat: "Floor Reached", val: "${state.floor}/${state.maxFloors}"}`,
      `{stat: "Turns Taken", val: "${state.turns}"}`,
      `{stat: "Final Gold", val: "${state.gold}g"}`,
      `{stat: "Jev Counters", val: "${esc(countersLabel)}"}`,
    ];
    return [
      'root = Stack([endHdr, statusCall, sumTable, newBtn], 10)',
      `endHdr = CardHeader("${title}", "${esc(state.won ? 'Champion of Chance' : 'Zero HP Reached')}", "${state.gold}g")`,
      `statusCall = Callout("${state.won ? 'VICTORY' : 'GAME OVER'}", "${esc(state.lastFeedback)}", "${state.won ? 'success' : 'danger'}")`,
      'sumTable = Table(cols, rows, "RUN AUTOPSY")',
      'cols = [{key: "stat", label: "Metric"}, {key: "val", label: "Value", align: "right"}]',
      `rows = [${summaryRows.join(', ')}]`,
      'newBtn = Button("PLAY NEW RUN", @GameAction("new_run", "run", "reset"), "primary")',
    ].join('\n');
  }

  if (state.phase === 'opener') {
    const cardsLit =
      '[' +
      state.openerCards
        .map(
          (c) =>
            `{id: "${c.id}", numeral: "${c.numeral}", name: "${c.name}", effect: "${esc(c.effect)}", tone: "${c.tone}", reversed: false, action: @GameAction("opener_pick", "${c.id}", "upright")}`,
        )
        .join(', ') +
      ']';
    return [
      'root = Stack([hdr, goalBox, hpBar, pactHand], 8)',
      'hdr = CardHeader("SILICON GAMBIT", "Beat 5 Floors & slay the Glitch Wyrm", "FLOOR 1/5")',
      'goalBox = Callout("HOW TO PLAY", "Roll dice into Attack, Shield & Jam slots before enemy shells fire. Jev adapts to your habits.", "info")',
      `hpBar = ProgressBar("HERO HP • ${state.gold}g", ${state.hp}, ${state.maxHp}, 10, "success", true)`,
      `pactHand = TarotHand(${cardsLit}, "CHOOSE STARTING BUILD (1 OF 3)")`,
    ].join('\n');
  }

  if (state.phase === 'map') {
    const optsLit =
      '[' +
      state.floorDoors
        .map(
          (d) =>
            `{label: "${esc(d.title)}", value: "${d.kind}", hint: "${esc(d.hint)}"}`,
        )
        .join(', ') +
      ']';
    const relicWord = state.relics.length === 1 ? 'RELIC' : 'RELICS';
    const mutDesc =
      state.floor >= 4 && state.bossMutator !== 'none'
        ? state.bossMutator === 'anti_even'
          ? 'Glitch Wyrm blocks EVEN attacks until you break it with [>=5] Jam or Drain Fang!'
          : state.bossMutator === 'shield_siphon'
            ? 'Glitch Wyrm drains 50% Shield as Boss HP when Live shells hit!'
            : 'Glitch Wyrm loads an extra Live shell next floor!'
        : '';
    const bossCallout = mutDesc
      ? `bossWarn = Callout("JEV BOSS ADAPTATION", "${esc(mutDesc)}", "danger")`
      : `bossWarn = Tag("${state.relics.length} ${relicWord} • SKULLS ${state.skulls}/3", "info")`;
    return [
      'root = Stack([mapHdr, vitalsBar, bossWarn, doorList], 10)',
      `mapHdr = CardHeader("FLOOR ${state.floor} CROSSROADS", "${esc(state.lastFeedback)}", "${state.gold}g")`,
      `vitalsBar = ProgressBar("HERO HP", ${state.hp}, ${state.maxHp}, 10, "${state.hp < 18 ? 'danger' : 'success'}", true)`,
      bossCallout,
      `doorList = ChoiceList("map_doors", ${optsLit}, @GameAction("map_pick", "door", "select"))`,
    ].join('\n');
  }

  if (state.phase === 'combat') {
    const selectedDie = state.rolledDice[state.selectedDieIndex];
    const selectedLabel =
      selectedDie && !selectedDie.used
        ? `SELECTED: d${selectedDie.sides}=${selectedDie.value}${state.coinAmpActive ? ' (2X!)' : ''}`
        : 'ALL DICE USED -> END TURN';
    const liveLeft = state.enemyChambers.slice(state.enemyChamberIdx).filter((s) => s === 'live').length;
    const blankLeft = state.enemyChambers.length - state.enemyChamberIdx - liveLeft;

    const slotsLit =
      '[' +
      state.slots
        .map((s) => {
          const canFit = Boolean(selectedDie && !selectedDie.used && !s.used && !s.locked && slotRuleMatches(selectedDie.value, s, state.relics));
          const ruleTxt = s.id === 'buckler' && state.relics.includes('iron_buckler') ? '[<=5]' : s.rule === 'le4' ? '[<=4]' : s.rule === 'ge5' ? '[>=5]' : `[${s.rule.toUpperCase()}]`;
          const pill = canFit ? slotLivePill(s, state, selectedDie) : '';
          return `{id: "${s.id}", name: "${s.name}", rule: "${ruleTxt}", formula: "${esc(slotFormulaLabel(s, state))}", pill: "${esc(pill)}", used: ${s.used}, locked: ${s.locked}, highlighted: ${canFit}, tone: "${s.tone}", action: @GameAction("slot_use", "${s.id}", "${state.selectedDieIndex}")}`;
        })
        .join(', ') +
      ']';

    const diceLit =
      '[' +
      state.rolledDice
        .map((d) => `{sides: ${d.sides}, value: ${d.value}, used: ${d.used}, cursed: ${Boolean(d.cursed)}}`)
        .join(', ') +
      ']';

    const stanceLabel =
      state.enemyStance === 'mirror_core'
        ? 'MIRROR CORE: Attacks reflect 11 HP! [>=5] breaks!'
        : state.enemyStance === 'spike_counter'
          ? `SPIKE COUNTER: Attacks reflect ${state.floor >= 3 ? 10 : 8} HP! [>=5] breaks!`
          : state.enemyStance === 'shield_breach'
            ? 'BREACH: Live pierces 60% Shield! [>=5] breaks!'
            : state.enemyId === 'dragon' && state.bossMutator === 'anti_even' && !state.dampenerBroken
              ? 'ANTI-EVEN FIREWALL: Even attacks 0 DMG! [>=5] breaks!'
              : state.enemyId === 'dragon' && state.bossMutator === 'shield_siphon'
                ? 'SIPHON MATRIX: Live steals 50% Shield!'
                : 'Tap Die -> Tap Gold Slot -> End Turn';

    return [
      'root = Stack([combatHdr, enemyHp, heroRow, chamber, slotBoard, diceTray, endBtn], 6)',
      `combatHdr = CardHeader("${esc(state.enemyName)}", "${esc(state.lastFeedback)}", "F${state.floor}/${state.maxFloors}")`,
      `enemyHp = ProgressBar("ENEMY HP", ${state.enemyHp}, ${state.enemyMaxHp}, 10, "danger", true)`,
      'heroRow = Row([heroHp, shieldBar], 8)',
      `heroHp = ProgressBar("HERO HP", ${state.hp}, ${state.maxHp}, 6, "${state.hp < 16 ? 'danger' : 'success'}", true)`,
      `shieldBar = ProgressBar("SHIELD", ${state.shield}, ${Math.max(30, state.shield)}, 6, "info", true)`,
      `chamber = ChamberRack(${liveLeft}, ${blankLeft}, ${state.enemyPeek ? `"${state.enemyPeek}"` : 'null'}, ${state.enemyThreatDmg}, "ENEMY CHAMBER", "${esc(stanceLabel)}")`,
      `slotBoard = SlotBoard(${slotsLit}, "TACTICAL SLOTS", "${esc(selectedLabel)}")`,
      `diceTray = DiceTray(${diceLit}, null, "ROLLED DICE POOL", null, null, ${state.selectedDieIndex})`,
      `endBtn = Button("END TURN (FIRE ENEMY SHELL)", @GameAction("end_turn", "combat", "fire"), "danger")`,
    ].join('\n');
  }

  if (state.phase === 'wager') {
    const liveLeft = state.wagerChambers.slice(state.wagerIdx).filter((s) => s === 'live').length;
    const blankLeft = state.wagerChambers.length - state.wagerIdx - liveLeft;
    const peekDisabled = state.gold < 15 || state.wagerPeek !== null;
    return [
      'root = Stack([wHdr, vitals, rack, wagerNote, btnCol], 8)',
      `wHdr = CardHeader("DEALER SHELL TABLE", "Pot: +${state.wagerPot}g (2x Self Blank)", "${state.gold}g")`,
      `vitals = ProgressBar("HERO HP • ${state.wagerShotsLeft} SHOTS LEFT", ${state.hp}, ${state.maxHp}, 10, "success", true)`,
      `rack = ChamberRack(${liveLeft}, ${blankLeft}, ${state.wagerPeek ? `"${state.wagerPeek}"` : 'null'}, 12, "LOADED CYLINDER", "Dealer fires back 9 DMG if you shoot Blank at him")`,
      `wagerNote = TextContent("${esc(state.lastFeedback)}", "muted")`,
      'btnCol = Buttons([bDealer, bSelf, bPeek], "column")',
      `bDealer = Button("FIRE AT DEALER (Live:+${state.wagerPot}g)", @GameAction("wager_dealer", "wager", "dealer"), "primary")`,
      `bSelf = Button("FIRE SELF (Blank:+${state.wagerPot * 2}g / Live:-12HP)", @GameAction("wager_self", "wager", "self"), "danger")`,
      `bPeek = Button("${state.wagerPeek ? `PEEKED: ${state.wagerPeek.toUpperCase()}` : state.gold < 15 ? 'PEEK (NEED 15g)' : 'PEEK NEXT SHELL (15g)'}", @GameAction("wager_peek", "wager", "peek"), "${peekDisabled ? 'ghost' : 'secondary'}")`,
    ].join('\n');
  }

  if (state.phase === 'shrine') {
    const cardsLit =
      '[' +
      state.shrineCards
        .map((c) => {
          const rev = Boolean(c.reversed);
          return `{id: "${c.id}", numeral: "${c.numeral}", name: "${c.name}", effect: "${esc(rev ? c.revEffect : c.effect)}", ${rev ? `curse: "${esc(c.curse)}", ` : ''}tone: "${c.tone}", reversed: ${rev}, action: @GameAction("shrine_pick", "${c.id}", "${rev ? 'reversed' : 'upright'}")}`;
        })
        .join(', ') +
      ']';
    return [
      'root = Stack([sHdr, shrineHand, skipBtn], 10)',
      `sHdr = CardHeader("ARCANA SHRINE", "${esc(state.lastFeedback)}", "F${state.floor}/${state.maxFloors}")`,
      `shrineHand = TarotHand(${cardsLit}, "PICK ONE PACT OR LEAVE")`,
      'skipBtn = Button("LEAVE SHRINE", @GameAction("shrine_skip", "shrine", "skip"), "secondary")',
    ].join('\n');
  }

  if (state.phase === 'market') {
    const stockRows: string[] = [];
    const shopBtnVars: string[] = [];
    const btns: string[] = [];
    if (!state.marketBought.includes('extra_d8') && state.dicePoolSpecs.length < 5) {
      const canD8 = state.gold >= 38;
      stockRows.push('{item: "+1 d8 Die", perk: "More Combat Rolls", cost: "38g"}');
      btns.push(`bD8 = Button("BUY d8 DIE (38g)", @GameAction("market_buy", "extra_d8", "38"), "${canD8 ? 'secondary' : 'ghost'}")`);
      shopBtnVars.push('bD8');
    }
    if (!state.marketBought.includes('odd_fang') && !state.slots.some((s) => s.id === 'odd_fang')) {
      const canFang = state.gold >= 32;
      stockRows.push('{item: "Drain Fang [ODD]", perk: "Heal + Break Dampener", cost: "32g"}');
      btns.push(`bFang = Button("DRAIN FANG (32g)", @GameAction("market_buy", "odd_fang", "32"), "${canFang ? 'secondary' : 'ghost'}")`);
      shopBtnVars.push('bFang');
    }
    if (!state.marketBought.includes('tonic')) {
      const canTon = state.gold >= 22 && state.hp < state.maxHp;
      const tonLabel = state.hp >= state.maxHp ? 'TONIC (FULL HP)' : 'TONIC +20HP (22g)';
      stockRows.push('{item: "Vital Tonic", perk: "Restore +20 HP", cost: "22g"}');
      btns.push(`bTon = Button("${tonLabel}", @GameAction("market_buy", "tonic", "22"), "${canTon ? 'secondary' : 'ghost'}")`);
      shopBtnVars.push('bTon');
    }
    btns.push('bLeave = Button("CONTINUE RUN", @GameAction("market_leave", "market", "leave"), "primary")');

    const coinWidget = state.marketCoinUsed
      ? `coinMsg = CoinFlip([{face: "${state.lastCoinResult[0]?.face ?? 'heads'}", label: "${state.lastCoinResult[0]?.label ?? 'CROWN'}"}], "FORTUNE COIN RESULT", "+55g Heads", "-15g & 4HP", 0, null)`
      : 'coinMsg = CoinFlip([{face: "heads", label: "CROWN?"}, {face: "tails", label: "SKULL?"}], "ONE-SHOT FORTUNE COIN", "+55g Heads", "-15g & 4HP", 0, @GameAction("market_coin", "market", "flip"))';

    const layoutParts = ['mHdr', 'mHp', 'coinMsg', 'mTable'];
    if (shopBtnVars.length > 0) layoutParts.push('mShopBtns');
    layoutParts.push('bLeave');

    return [
      `root = Stack([${layoutParts.join(', ')}], 8)`,
      `mHdr = CardHeader("GOBLIN COIN BOOTH", "${esc(state.lastFeedback)}", "${state.gold}g")`,
      `mHp = ProgressBar("HERO HP", ${state.hp}, ${state.maxHp}, 10, "${state.hp < 18 ? 'danger' : 'success'}", true)`,
      coinWidget,
      'mTable = Table(cols, rows, "BLACK-MARKET UPGRADES")',
      'cols = [{key: "item", label: "Upgrade"}, {key: "perk", label: "Effect"}, {key: "cost", label: "Cost", align: "right"}]',
      `rows = [${stockRows.length > 0 ? stockRows.join(', ') : '{item: "Sold Out", perk: "Booth Emptied", cost: "-"}'}]`,
      ...(shopBtnVars.length > 0 ? [`mShopBtns = Buttons([${shopBtnVars.join(', ')}], "row")`] : []),
      ...btns,
    ].join('\n');
  }

  // Skull gate
  return [
    'root = Stack([kHdr, vitals, skullWidget], 10)',
    `kHdr = CardHeader("BLOOD SKULL GATE", "${esc(state.lastFeedback)}", "${state.gold}g")`,
    `vitals = ProgressBar("HERO HP", ${state.hp}, ${state.maxHp}, 10, "${state.hp < 18 ? 'danger' : 'success'}", true)`,
    `skullWidget = SkullTrack(${state.skulls}, 3, "BLOOD SKULL GATE (${state.skulls}/3)", "PUSH SKULL: -6 Max HP for +65g + Cursed d10 (Boss scales). CASHOUT: Mend +22 HP.", @GameAction("skull_push", "skull", "push"), @GameAction("skull_cashout", "skull", "cashout"))`,
  ].join('\n');
}
