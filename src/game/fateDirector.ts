import type {
  CoinSpec,
  DiceSpec,
  JevQuestionAnswer,
  TarotCardSpec,
  ThemePalette,
} from '../renderer/types.ts';
import type { GameProgressState } from './progression.ts';
import type { EncounterKind } from './tilemap.ts';

export type FateCraft = 'tarot' | 'dice' | 'coin';
export type OmenKind = 'calm' | 'greedy' | 'reckless' | 'cunning' | 'doomed' | 'blessed';
export type TwistKind =
  | 'none'
  | 'mimic'
  | 'cursed_bargain'
  | 'double_stakes'
  | 'secret_cache'
  | 'rule_bend';

export interface JevMemoryEntry {
  turn: number;
  encounter: EncounterKind;
  omen: OmenKind;
  escalation: number;
  twist: TwistKind;
  deepenCraftProb: number;
  favoredCraft: FateCraft | 'balanced';
}

export interface TarotCardDef {
  id: string;
  numeral: string;
  name: string;
  subtitle: string;
  effect: string;
  revEffect: string;
  curse: string;
  tone: 'accent' | 'success' | 'warning' | 'danger' | 'info';
}

export interface FateProfile {
  affinity: {
    tarot: number;
    dice: number;
    coin: number;
    skull: number;
  };
  craftTier: {
    tarot: 1 | 2 | 3;
    dice: 1 | 2 | 3;
    coin: 1 | 2 | 3;
  };
  dominantCraft: FateCraft | 'balanced';
  skulls: number;
  maxSkulls: number;
  skullStreak: number;
  activeRuleTwists: string[];
  omen: OmenKind;
  activeTwist: TwistKind;
  coinStreak: number;
  lastDiceRoll: DiceSpec[];
  lastCoins: CoinSpec[];
  currentTarotIds: string[];
  reversedCardIds: string[];
  curses: string[];
  relics: string[];
  chestOpened: boolean;
  chestMimicRevealed: boolean;
  jevChain: JevMemoryEntry[];
  actionNonce: number;
}

export const ARCANA_DECK: TarotCardDef[] = [
  {
    id: 'fool',
    numeral: '0',
    name: 'THE FOOL',
    subtitle: 'Chaos Spark',
    effect: '+45g & +1 Dice Affin.',
    revEffect: '+110g & Free Vault',
    curse: '-10 HP Reckless Tax',
    tone: 'accent',
  },
  {
    id: 'magician',
    numeral: 'I',
    name: 'MAGICIAN',
    subtitle: 'Arcane Conduit',
    effect: '+20 MP & 160 Wyrm DMG',
    revEffect: '380 Wyrm DMG Burst',
    curse: '+10% Shop Markup',
    tone: 'info',
  },
  {
    id: 'empress',
    numeral: 'III',
    name: 'EMPRESS',
    subtitle: 'Vital Bloom',
    effect: 'Heal +35 HP & +1 Elixir',
    revEffect: 'Full Heal & +2 Elixirs',
    curse: '-15 Max HP Pact',
    tone: 'success',
  },
  {
    id: 'wheel',
    numeral: 'X',
    name: 'THE WHEEL',
    subtitle: 'Spiral Fate',
    effect: '+55g & Advance Craft',
    revEffect: '+150g & Relic Spin',
    curse: 'Jev Escalation +1',
    tone: 'warning',
  },
  {
    id: 'death',
    numeral: 'XIII',
    name: 'DEATH',
    subtitle: 'Skull Tithe',
    effect: '+1 Skull & +95g Loot',
    revEffect: '+2 Skulls & +220g',
    curse: '-16 HP Blood Toll',
    tone: 'danger',
  },
  {
    id: 'temperance',
    numeral: 'XIV',
    name: 'TEMPERANCE',
    subtitle: 'Clean Slate',
    effect: 'Clear 1 Curse & +25 HP',
    revEffect: 'Clear All Curses',
    curse: 'Halves Coin Streak',
    tone: 'success',
  },
  {
    id: 'devil',
    numeral: 'XV',
    name: 'THE DEVIL',
    subtitle: 'Black Contract',
    effect: 'Unlock Vault & +85g',
    revEffect: 'Vault + Relic +140g',
    curse: 'Dragon Shield +150',
    tone: 'danger',
  },
  {
    id: 'tower',
    numeral: 'XVI',
    name: 'THE TOWER',
    subtitle: 'Lightning Shatter',
    effect: '-320 Boss Shield',
    revEffect: '-550 Shield & 450 DMG',
    curse: '-14 HP Shock',
    tone: 'danger',
  },
  {
    id: 'star',
    numeral: 'XVII',
    name: 'THE STAR',
    subtitle: 'Astral Sight',
    effect: '+25 XP & Scry Dragon',
    revEffect: 'Grant Loaded Pip Relic',
    curse: '-25g Offering',
    tone: 'info',
  },
  {
    id: 'moon',
    numeral: 'XVIII',
    name: 'THE MOON',
    subtitle: 'Shadow Coin',
    effect: '-25% Shop & +1 Coin Affin.',
    revEffect: 'Force Coin Edge Next',
    curse: 'Mimic Odds Rise',
    tone: 'info',
  },
  {
    id: 'sun',
    numeral: 'XIX',
    name: 'THE SUN',
    subtitle: 'Solar Sigil',
    effect: 'Flame +40% & +100g',
    revEffect: 'Flame +80% & +160g',
    curse: '-12 HP Sunburn',
    tone: 'warning',
  },
  {
    id: 'hermit',
    numeral: 'IX',
    name: 'THE HERMIT',
    subtitle: 'Iron Lantern',
    effect: '+30 Max HP & Shield',
    revEffect: '+60 Max HP Fortress',
    curse: '-30g Shrine Toll',
    tone: 'accent',
  },
];

export const RELIC_POOL = [
  'CROWN SHARD',
  'LOADED PIP',
  'TWO-HEADED COIN',
  'BLOOD TAROT',
  'GLITCH LENS',
  'IRON SHACKLE',
  'GOLD MAGNET',
  'VOID FANG',
] as const;

const SKULL_TWISTS = [
  'TWIST 1: +1 Extra Die in every roll',
  'TWIST 2: Reversed Arcana cards unlock',
  'TWIST 3: Coins gain +15% Glitch Edge',
  'TWIST 4: Boss Shield cracks faster per skull',
  'TWIST 5: Double Loot & Mythic Chests',
];

function deterministicUnit(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

function pickFromDeck(seed: number, count: number, reversedChance: number): { ids: string[]; revIds: string[] } {
  const pool = [...ARCANA_DECK];
  const ids: string[] = [];
  const revIds: string[] = [];
  for (let i = 0; i < count && pool.length > 0; i++) {
    const idx = Math.floor(deterministicUnit(seed + i * 31) * pool.length) % pool.length;
    const [chosen] = pool.splice(idx, 1);
    ids.push(chosen.id);
    if (deterministicUnit(seed + i * 97 + 13) < reversedChance) {
      revIds.push(chosen.id);
    }
  }
  return { ids, revIds };
}

export function createInitialFateProfile(): FateProfile {
  return {
    affinity: { tarot: 0, dice: 0, coin: 0, skull: 0 },
    craftTier: { tarot: 1, dice: 1, coin: 1 },
    dominantCraft: 'balanced',
    skulls: 0,
    maxSkulls: 5,
    skullStreak: 0,
    activeRuleTwists: [],
    omen: 'calm',
    activeTwist: 'none',
    coinStreak: 0,
    lastDiceRoll: [
      { sides: 6, value: 4, locked: false },
      { sides: 6, value: 3, locked: false },
    ],
    lastCoins: [{ face: 'heads', label: 'CROWN' }],
    currentTarotIds: ['sun', 'moon'],
    reversedCardIds: [],
    curses: [],
    relics: [],
    chestOpened: false,
    chestMimicRevealed: false,
    jevChain: [],
    actionNonce: 1,
  };
}

export function getDominantCraft(fate: FateProfile): FateCraft | 'balanced' {
  const entries: Array<[FateCraft, number]> = [
    ['tarot', fate.affinity.tarot],
    ['dice', fate.affinity.dice],
    ['coin', fate.affinity.coin],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  if (entries[0][1] <= 0) return 'balanced';
  if (entries[0][1] === entries[1][1]) return entries[0][0];
  return entries[0][0];
}

export function getEvolvedDiceSpec(fate: FateProfile): Array<{ sides: number; cursed?: boolean }> {
  const tier = fate.craftTier.dice;
  const spec: Array<{ sides: number; cursed?: boolean }> =
    tier === 1
      ? [{ sides: 6 }, { sides: 6 }]
      : tier === 2
        ? [{ sides: 8 }, { sides: 8 }, { sides: 6 }]
        : [{ sides: 10 }, { sides: 10 }, { sides: 10 }, { sides: 20, cursed: true }];

  if (fate.skulls >= 1) {
    spec.push({ sides: tier >= 2 ? 8 : 6 });
  }
  if (fate.relics.includes('VOID FANG')) {
    spec.push({ sides: 12, cursed: true });
  }
  return spec;
}

export function getEvolvedCoinSpec(fate: FateProfile): { count: number; edgeChance: number; headsChance: number } {
  const tier = fate.craftTier.coin;
  const count = tier === 1 ? 1 : tier === 2 ? 2 : 3;
  const edgeChance =
    (tier === 1 ? 0.05 : tier === 2 ? 0.12 : 0.18) + (fate.skulls >= 3 ? 0.08 : 0);
  const headsChance = fate.relics.includes('TWO-HEADED COIN') ? 0.65 : 0.5;
  return { count, edgeChance, headsChance };
}

export function buildTarotHandForState(fate: FateProfile): TarotCardSpec[] {
  const count = fate.craftTier.tarot >= 2 ? 3 : 2;
  const ids = fate.currentTarotIds.slice(0, count);
  while (ids.length < count) {
    const fallback = ARCANA_DECK[ids.length % ARCANA_DECK.length].id;
    if (!ids.includes(fallback)) ids.push(fallback);
    else ids.push(ARCANA_DECK[(ids.length + 3) % ARCANA_DECK.length].id);
  }
  return ids.map((id) => {
    const def = ARCANA_DECK.find((c) => c.id === id) ?? ARCANA_DECK[0];
    const reversed = fate.reversedCardIds.includes(id);
    return {
      id: def.id,
      numeral: def.numeral,
      name: def.name,
      subtitle: def.subtitle,
      effect: reversed ? def.revEffect : def.effect,
      curse: reversed ? def.curse : undefined,
      tone: def.tone,
      reversed,
      action: {
        type: 'GameAction',
        params: {
          verb: 'tarot_pick',
          target: def.id,
          payload: reversed ? 'reversed' : 'upright',
        },
      },
    };
  });
}

export function getOmenColor(omen: OmenKind, theme: ThemePalette): string | undefined {
  switch (omen) {
    case 'greedy':
      return theme.accent;
    case 'reckless':
      return theme.warning;
    case 'cunning':
      return theme.info;
    case 'doomed':
      return theme.danger;
    case 'blessed':
      return theme.success;
    case 'calm':
    default:
      return undefined;
  }
}

export function getFateHudSummary(state: GameProgressState): {
  skullLabel: string;
  craftLabel: string;
  omenLabel: string;
} {
  const f = state.fate;
  const dom = getDominantCraft(f);
  const craftLabel =
    dom === 'balanced'
      ? `T1 MIX`
      : `${dom.toUpperCase()} T${f.craftTier[dom]}`;
  return {
    skullLabel: `SKULLS ${f.skulls}/${f.maxSkulls}`,
    craftLabel,
    omenLabel: `OMEN: ${f.omen.toUpperCase()}`,
  };
}

export function buildRecursiveJevPayload(
  state: GameProgressState,
  encounter: EncounterKind,
  actionVerb: string,
  actionDetail: string,
): {
  state: Record<string, unknown>;
  questions: Record<string, { type: 'choice' | 'score' | 'noul'; instructions: string; criteria?: Record<string, string>; levels?: string[] }>;
} {
  const f = state.fate;
  return {
    state: {
      encounter,
      actionVerb,
      actionDetail,
      hero: { hp: state.hp, maxHp: state.maxHp, mp: state.mp, gold: state.gold, level: state.level },
      dragon: { hp: state.dragon.hp, shield: state.dragon.shield, defeated: state.dragon.defeated },
      affinity: f.affinity,
      craftTier: f.craftTier,
      dominantCraft: getDominantCraft(f),
      skulls: f.skulls,
      curses: f.curses,
      relics: f.relics,
      previousJevChain: f.jevChain.slice(-5),
    },
    questions: {
      omen: {
        type: 'choice',
        instructions: 'Read the hero fate trajectory based on prior decisions, skulls, curses, and preferred craft.',
        criteria: {
          calm: 'Balanced opening play with low risk',
          greedy: 'Pushing gold wagers, coins, or secret vault trades',
          reckless: 'Taking curses, skull escalations, or heavy gambles at lower HP',
          cunning: 'Locking dice, exploiting relics, or reading boss counters',
          doomed: 'High skull stack with active curses and danger ahead',
          blessed: 'Strong streak, relics collected, and high confidence',
        },
      },
      escalation: {
        type: 'score',
        instructions: 'Rate how dramatically dungeon rules and stakes should mutate on this turn (0 calm to 3 extreme).',
        levels: ['calm', 'stirring', 'volatile', 'chaotic'],
      },
      twist: {
        type: 'choice',
        instructions: 'Select an unexpected dungeon twist emerging from prior state.',
        criteria: {
          none: 'Straight encounter resolution',
          mimic: 'Trap or mimic ambush suspicion on chests and wagers',
          cursed_bargain: 'Tempting reversed power carrying a price',
          double_stakes: 'Raise payout and incoming risk together',
          secret_cache: 'Reveal hidden vault wares or bonus relic chance',
          rule_bend: 'Mutate dice sides, edge odds, or boss shield resistance',
        },
      },
      deepen_craft: {
        type: 'noul',
        instructions: 'Should the hero preferred Fate craft (Tarot, Dice, or Coin) evolve in complexity right now?',
      },
    },
  };
}

export function synthesizeOfflineJevAnswers(
  state: GameProgressState,
  encounter: EncounterKind,
  actionVerb: string,
): Record<string, JevQuestionAnswer> {
  const f = state.fate;
  const dom = getDominantCraft(f);
  const omen: OmenKind =
    f.skulls >= 3 || f.curses.length >= 2
      ? 'doomed'
      : dom === 'coin' || actionVerb.includes('coin')
        ? 'greedy'
        : dom === 'tarot'
          ? state.hp < state.maxHp * 0.65
            ? 'reckless'
            : 'blessed'
          : dom === 'dice'
            ? 'cunning'
            : 'calm';

  const escalation = Math.min(3, f.skulls + (f.curses.length > 0 ? 1 : 0));
  const twist: TwistKind =
    encounter === 'chest'
      ? f.skulls >= 1
        ? 'mimic'
        : 'secret_cache'
      : encounter === 'skull'
        ? 'rule_bend'
        : omen === 'greedy'
          ? 'double_stakes'
          : f.curses.length > 0
            ? 'cursed_bargain'
            : 'none';

  const maxAffinity = Math.max(f.affinity.tarot, f.affinity.dice, f.affinity.coin);
  const deepenProb = Math.min(0.92, 0.28 + maxAffinity * 0.16 + f.skulls * 0.08);

  return {
    omen: { type: 'choice', choice: omen, confidence: 0.72 },
    escalation: { type: 'score', score: escalation, confidence: 0.68 },
    twist: { type: 'choice', choice: twist, confidence: 0.64 },
    deepen_craft: { type: 'noul', noul: deepenProb, confidence: deepenProb },
  };
}

function maybeUpgradeCraft(
  state: GameProgressState,
  craft: FateCraft,
  deepenProb: number,
  nowMs: number,
): string | null {
  const f = state.fate;
  const aff = f.affinity[craft];
  const curTier = f.craftTier[craft];
  let nextTier: 1 | 2 | 3 = curTier;

  if (curTier === 1 && (aff >= 2 || (aff >= 1 && deepenProb >= 0.58))) {
    nextTier = 2;
  } else if (curTier === 2 && (aff >= 4 || (aff >= 3 && deepenProb >= 0.7))) {
    nextTier = 3;
  }

  if (nextTier === curTier) return null;
  f.craftTier[craft] = nextTier;
  const detail =
    craft === 'dice'
      ? nextTier === 2
        ? 'Dice Pool grew to 3 dice (2d8 + 1d6 + Lock)'
        : 'Mythic Pool: 3d10 + Cursed d20 Void Die!'
      : craft === 'coin'
        ? nextTier === 2
          ? '2 Fate Coins + 12% Glitch Edge chance!'
          : '3 Fate Coins + 18% Glitch Edge & Multiplier!'
        : nextTier === 2
          ? '3-Card Tarot Spread + Reversed Arcana!'
          : '3-Card Dark Spread + Boosted Reversed Pacts!';

  const title = `${craft.toUpperCase()} EVOLVED: TIER ${nextTier}!`;
  state.unlockToast = { title, subtitle: detail, untilMs: nowMs + 3600 };
  return title;
}

export function ingestJevDecision(
  state: GameProgressState,
  encounter: EncounterKind,
  answers: Record<string, JevQuestionAnswer>,
  nowMs = Date.now(),
): void {
  const f = state.fate;
  const omenRaw = answers.omen?.choice;
  const omen: OmenKind =
    omenRaw === 'greedy' ||
    omenRaw === 'reckless' ||
    omenRaw === 'cunning' ||
    omenRaw === 'doomed' ||
    omenRaw === 'blessed' ||
    omenRaw === 'calm'
      ? omenRaw
      : f.skulls >= 3
        ? 'doomed'
        : 'calm';
  const esc = typeof answers.escalation?.score === 'number' ? answers.escalation.score : f.skulls;
  const twistRaw = answers.twist?.choice;
  const twist: TwistKind =
    twistRaw === 'mimic' ||
    twistRaw === 'cursed_bargain' ||
    twistRaw === 'double_stakes' ||
    twistRaw === 'secret_cache' ||
    twistRaw === 'rule_bend'
      ? twistRaw
      : 'none';
  const deepenProb = typeof answers.deepen_craft?.noul === 'number' ? answers.deepen_craft.noul : 0.4;

  f.omen = omen;
  f.activeTwist = twist;
  f.dominantCraft = getDominantCraft(f);
  f.jevChain.push({
    turn: f.jevChain.length + 1,
    encounter,
    omen,
    escalation: Number(esc.toFixed(2)),
    twist,
    deepenCraftProb: Number(deepenProb.toFixed(2)),
    favoredCraft: f.dominantCraft,
  });
  if (f.jevChain.length > 6) f.jevChain.shift();

  // Refresh Tarot hand count/reversed status based on craft tier & Jev escalation
  const desiredCards = f.craftTier.tarot >= 2 ? 3 : 2;
  const revChance = f.craftTier.tarot >= 2 || f.skulls >= 2 ? Math.min(0.65, 0.25 + esc * 0.12) : 0;
  if (f.currentTarotIds.length !== desiredCards) {
    const drawn = pickFromDeck(f.actionNonce * 13 + state.stats.turnsTaken + 7, desiredCards, revChance);
    f.currentTarotIds = drawn.ids;
    f.reversedCardIds = drawn.revIds;
  }

  // Upgrade dominant craft if Jev favors deepening
  if (f.dominantCraft !== 'balanced') {
    maybeUpgradeCraft(state, f.dominantCraft, deepenProb, nowMs);
  }

  // Sync dice array length when tier upgrades
  const targetDiceSpec = getEvolvedDiceSpec(f);
  if (f.lastDiceRoll.length !== targetDiceSpec.length) {
    f.lastDiceRoll = targetDiceSpec.map((spec, idx) => ({
      sides: spec.sides,
      value: Math.max(1, Math.min(spec.sides, ((f.actionNonce + idx * 3) % spec.sides) + 1)),
      locked: false,
      cursed: spec.cursed,
    }));
  }
}

function awardNextRelic(state: GameProgressState): string | null {
  const f = state.fate;
  const next = RELIC_POOL.find((r) => !f.relics.includes(r));
  if (!next) return null;
  f.relics.push(next);
  return next;
}

export interface FateActionResult {
  handled: boolean;
  feedback: string;
  sfx: 'coin' | 'hit' | 'fanfare' | 'confirm';
}

export function resolveFateAction(
  state: GameProgressState,
  encounter: EncounterKind,
  verbRaw: string,
  targetRaw: string,
  payloadRaw: string,
  nowMs = Date.now(),
): FateActionResult {
  const f = state.fate;
  const verb = verbRaw.trim().toLowerCase();
  const target = targetRaw.trim().toLowerCase();
  const payload = payloadRaw.trim().toLowerCase();
  f.actionNonce += 1;

  const unlock = (title: string, subtitle: string): void => {
    state.unlockToast = { title, subtitle, untilMs: nowMs + 3400 };
  };

  if (verb === 'dice_toggle_lock') {
    const idx = Number.parseInt(target, 10);
    if (Number.isFinite(idx) && f.lastDiceRoll[idx]) {
      f.lastDiceRoll[idx].locked = !f.lastDiceRoll[idx].locked;
      const lockedCount = f.lastDiceRoll.filter((d) => d.locked).length;
      return {
        handled: true,
        feedback: `Die ${idx + 1} (d${f.lastDiceRoll[idx].sides}=${f.lastDiceRoll[idx].value}) ${f.lastDiceRoll[idx].locked ? 'LOCKED' : 'unlocked'}. (${lockedCount} locked)`,
        sfx: 'confirm',
      };
    }
    return { handled: true, feedback: 'Tap a die before rolling to lock its face.', sfx: 'confirm' };
  }

  if (verb === 'tarot_pick') {
    const card = ARCANA_DECK.find((c) => c.id === target) ?? ARCANA_DECK[0];
    const reversed = payload === 'reversed' || f.reversedCardIds.includes(card.id);
    f.affinity.tarot += 1;
    f.dominantCraft = getDominantCraft(f);

    let note = '';
    if (card.id === 'fool') {
      state.gold += reversed ? 110 : 45;
      if (reversed) state.secretVaultUnlocked = true;
      note = reversed ? '+110g & Secret Vault opened!' : '+45g & Chaos Spark!';
    } else if (card.id === 'magician') {
      state.mp = Math.min(state.maxMp + 20, state.mp + 20);
      state.maxMp += 20;
      const dmg = reversed ? 380 : 160;
      state.dragon.hp = Math.max(0, state.dragon.hp - dmg);
      note = `+20 Max MP & zapped Glitch Dragon for ${dmg} DMG!`;
    } else if (card.id === 'empress') {
      if (reversed) {
        state.maxHp = Math.max(60, state.maxHp - 15);
        state.hp = state.maxHp;
        state.inventory.elixirs += 2;
        note = 'Full HP & +2 Elixirs (-15 Max HP pact)!';
      } else {
        state.hp = Math.min(state.maxHp, state.hp + 35);
        state.inventory.elixirs += 1;
        note = 'Healed +35 HP & +1 Elixir!';
      }
    } else if (card.id === 'wheel') {
      state.gold += reversed ? 150 : 55;
      if (reversed) {
        const relic = awardNextRelic(state);
        note = relic ? `+150g & Relic ${relic}!` : '+150g Fate Spin!';
      } else {
        note = '+55g & boosted Craft Momentum!';
      }
    } else if (card.id === 'death') {
      f.skulls = Math.min(f.maxSkulls, f.skulls + (reversed ? 2 : 1));
      f.skullStreak += reversed ? 2 : 1;
      const twistIdx = Math.min(SKULL_TWISTS.length - 1, Math.max(0, f.skulls - 1));
      if (!f.activeRuleTwists.includes(SKULL_TWISTS[twistIdx])) {
        f.activeRuleTwists.push(SKULL_TWISTS[twistIdx]);
      }
      state.gold += reversed ? 220 : 95;
      note = `+${reversed ? 2 : 1} Skull Checkpoint & +${reversed ? 220 : 95}g!`;
    } else if (card.id === 'temperance') {
      if (reversed) f.curses = [];
      else if (f.curses.length > 0) f.curses.pop();
      state.hp = Math.min(state.maxHp, state.hp + 25);
      note = 'Cleansed curse energy & healed +25 HP!';
    } else if (card.id === 'devil') {
      state.secretVaultUnlocked = true;
      state.gold += reversed ? 140 : 85;
      const relic = reversed ? awardNextRelic(state) : null;
      note = `Secret Vault opened +${reversed ? 140 : 85}g${relic ? ` + ${relic}` : ''}!`;
    } else if (card.id === 'tower') {
      const sDmg = reversed ? 550 : 320;
      state.dragon.shield = Math.max(0, state.dragon.shield - sDmg);
      if (reversed) state.dragon.hp = Math.max(0, state.dragon.hp - 450);
      note = `Shattered ${sDmg} Dragon Shield${reversed ? ' & 450 HP' : ''}!`;
    } else if (card.id === 'star') {
      state.xp += 25;
      if (reversed && !f.relics.includes('LOADED PIP')) {
        f.relics.push('LOADED PIP');
        note = 'Granted Relic LOADED PIP (+2 every Dice sum)!';
      } else {
        note = '+25 XP & Wyrm intent illuminated!';
      }
    } else if (card.id === 'moon') {
      state.blessing = 'shadow';
      f.affinity.coin += 1;
      note = '-25% Shop Prices & +1 Coin Edge intuition!';
    } else if (card.id === 'sun') {
      state.blessing = 'flame';
      state.gold += reversed ? 160 : 100;
      note = `Solar Pact (+Fire DMG) & +${reversed ? 160 : 100}g!`;
    } else {
      state.maxHp += reversed ? 60 : 30;
      state.hp = Math.min(state.maxHp, state.hp + (reversed ? 60 : 30));
      note = `Fortified +${reversed ? 60 : 30} Max HP!`;
    }

    if (f.relics.includes('BLOOD TAROT')) {
      state.hp = Math.min(state.maxHp, state.hp + 12);
    }

    if (reversed) {
      if (!f.curses.includes(card.curse)) f.curses.push(card.curse);
      state.hp = Math.max(10, state.hp - 12);
      note += ` Curse bound: ${card.curse}.`;
    }

    maybeUpgradeCraft(state, 'tarot', 0.6, nowMs);
    const nextCount = f.craftTier.tarot >= 2 ? 3 : 2;
    const revOdds = f.craftTier.tarot >= 2 || f.skulls >= 2 ? 0.45 : 0.15;
    const redrawn = pickFromDeck(f.actionNonce * 19 + 5, nextCount, revOdds);
    f.currentTarotIds = redrawn.ids;
    f.reversedCardIds = redrawn.revIds;

    unlock(`${card.name}${reversed ? ' [REV]' : ''}`, note);
    state.lastFeedback = `${card.name}${reversed ? ' (REVERSED)' : ''}: ${note}`;
    return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
  }

  if (verb === 'dice_roll') {
    f.affinity.dice += 1;
    f.dominantCraft = getDominantCraft(f);
    const specs = getEvolvedDiceSpec(f);
    const prev = f.lastDiceRoll;
    const rolled: DiceSpec[] = specs.map((spec, idx) => {
      const keepLocked = prev[idx]?.locked === true && prev[idx]?.sides === spec.sides;
      const u = deterministicUnit(f.actionNonce * 41 + idx * 17 + state.stats.turnsTaken * 7);
      const val = keepLocked ? prev[idx].value : 1 + (Math.floor(u * spec.sides) % spec.sides);
      return { sides: spec.sides, value: val, locked: false, cursed: spec.cursed };
    });
    f.lastDiceRoll = rolled;

    const relicBonus = f.relics.includes('LOADED PIP') ? 2 : 0;
    const sum = rolled.reduce((acc, d) => acc + d.value, 0) + relicBonus;
    const hasVoidCrit = rolled.some((d) => d.cursed && d.value >= 15);
    const hasCursedOne = rolled.some((d) => d.cursed && d.value === 1);
    if (hasCursedOne) {
      state.hp = Math.max(8, state.hp - 10);
    }

    maybeUpgradeCraft(state, 'dice', 0.62, nowMs);

    if (encounter === 'chest') {
      const targetVal = 8 + f.skulls;
      f.chestOpened = true;
      if (sum >= targetVal || hasVoidCrit) {
        f.chestMimicRevealed = false;
        const loot = (65 + f.skulls * 25 + (f.relics.includes('GOLD MAGNET') ? 40 : 0)) * (f.skulls >= 5 ? 2 : 1);
        state.gold += loot;
        const relic = awardNextRelic(state);
        unlock('CHEST CRACKED!', `+${loot}g${relic ? ` & Relic: ${relic}` : ''}`);
        state.lastFeedback = `Rolled ${sum} (vs ${targetVal}+) — Chest popped open! +${loot}g${relic ? ` & ${relic}` : ''}!`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
      }
      f.chestMimicRevealed = true;
      state.hp = Math.max(10, state.hp - 16);
      state.lastFeedback = `Rolled ${sum} (needed ${targetVal}+) — MIMIC BITE! Took 16 DMG!`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'hit' };
    }

    if (encounter === 'merchant') {
      const targetVal = 9 + f.skulls;
      if (sum >= targetVal || hasVoidCrit) {
        const openedNow = !state.secretVaultUnlocked;
        state.secretVaultUnlocked = true;
        const winGold = 50 + f.skulls * 20;
        state.gold += winGold;
        if (openedNow) {
          unlock('DICE OPENED VAULT!', `Rolled ${sum}! Void Lance + ${winGold}g!`);
        }
        state.lastFeedback = `Grix blinked at your ${sum} vs ${targetVal}+! Won +${winGold}g${openedNow ? ' & unlocked Secret Vault!' : '!'}`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'coin' };
      }
      const loss = Math.min(state.gold, 15);
      state.gold -= loss;
      state.lastFeedback = `Rolled ${sum} (needed ${targetVal}+) — Grix pocketed ${loss}g ante.`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'hit' };
    }

    if (encounter === 'dragon' && !state.dragon.defeated) {
      state.stats.turnsTaken += 1;
      const base = sum * (28 + f.skulls * 8) + (hasVoidCrit ? 420 : 0) + (f.relics.includes('VOID FANG') ? 260 : 0);
      const shieldDmg = Math.round(base * 0.75) + f.skulls * 40;
      state.dragon.shield = Math.max(0, state.dragon.shield - shieldDmg);
      state.dragon.hp = Math.max(0, state.dragon.hp - base);
      const taken = state.dragon.hp === 0 ? 0 : Math.max(4, Math.round(18 * (f.relics.includes('IRON SHACKLE') ? 0.75 : 1)));
      state.hp = Math.max(10, state.hp - taken);
      state.turnLog.push({ turn: `T${state.stats.turnsTaken}`, dealt: base, taken });
      if (state.turnLog.length > 6) state.turnLog.shift();
      if (state.dragon.hp === 0) {
        state.dragon.defeated = true;
        state.questStep = 4;
        state.level += 1;
        state.gold += 300;
        unlock('WYRM SHATTERED BY FATE DICE!', `+300g Loot • LV ${state.level}`);
      }
      state.lastFeedback = `Dice Roll (${sum}${hasVoidCrit ? ' VOID CRIT!' : ''}) dealt ${base} DMG${hasCursedOne ? ' (-10 HP cursed 1)' : ''}! Dragon countered for ${taken}.`;
      return { handled: true, feedback: state.lastFeedback, sfx: state.dragon.defeated ? 'fanfare' : 'hit' };
    }

    state.gold += sum * 4;
    state.lastFeedback = `Rolled ${sum} across ${rolled.length} dice (+${sum * 4}g Resonance)!`;
    return { handled: true, feedback: state.lastFeedback, sfx: 'coin' };
  }

  if (verb === 'coin_flip') {
    f.affinity.coin += 1;
    f.dominantCraft = getDominantCraft(f);
    const spec = getEvolvedCoinSpec(f);
    const coins: CoinSpec[] = [];
    let headsCount = 0;
    let edgeCount = 0;

    for (let i = 0; i < spec.count; i++) {
      const r = deterministicUnit(f.actionNonce * 53 + i * 23 + f.coinStreak * 11);
      if (r < spec.edgeChance) {
        coins.push({ face: 'edge', label: 'GLITCH!' });
        edgeCount += 1;
      } else if (r < spec.edgeChance + spec.headsChance) {
        coins.push({ face: 'heads', label: 'CROWN' });
        headsCount += 1;
      } else {
        coins.push({ face: 'tails', label: 'SKULL' });
      }
    }
    f.lastCoins = coins;
    maybeUpgradeCraft(state, 'coin', 0.62, nowMs);

    if (edgeCount > 0) {
      f.coinStreak += 2;
      state.secretVaultUnlocked = true;
      state.gold += 110;
      const relic = awardNextRelic(state);
      if (encounter === 'dragon' && !state.dragon.defeated) {
        state.dragon.shield = Math.max(0, state.dragon.shield - 350);
        state.dragon.hp = Math.max(0, state.dragon.hp - 500);
      }
      unlock('COIN LANDED ON EDGE!', `Glitch miracle! +110g${relic ? ` & ${relic}` : ' & Vault Open!'}`);
      state.lastFeedback = `GLITCH EDGE! Rules bent: +110g${relic ? ` + ${relic}` : ''}, Secret Vault open!`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
    }

    if (headsCount > coins.length / 2 || (coins.length === 2 && headsCount === 1 && f.coinStreak > 0)) {
      f.coinStreak += 1;
      const bonus = (40 + f.coinStreak * 25 + f.skulls * 20) * (f.relics.includes('GOLD MAGNET') ? 1.25 : 1);
      const payout = Math.round(bonus);
      state.gold += payout;
      if (encounter === 'dragon' && !state.dragon.defeated) {
        const dmg = 340 + f.coinStreak * 150;
        state.dragon.hp = Math.max(0, state.dragon.hp - dmg);
        state.stats.turnsTaken += 1;
        state.turnLog.push({ turn: `T${state.stats.turnsTaken}`, dealt: dmg, taken: 12 });
        if (state.dragon.hp === 0) {
          state.dragon.defeated = true;
          state.questStep = 4;
          state.level += 1;
          state.gold += 300;
        }
        state.lastFeedback = `${headsCount}x HEADS (Streak x${f.coinStreak})! Reflected ${dmg} DMG & +${payout}g!`;
        return { handled: true, feedback: state.lastFeedback, sfx: 'hit' };
      }
      if (encounter === 'chest') {
        f.chestOpened = true;
        const relic = f.coinStreak >= 2 ? awardNextRelic(state) : null;
        if (relic) unlock('STREAK RELIC!', relic);
      }
      state.lastFeedback = `${headsCount}/${coins.length} HEADS (Streak x${f.coinStreak})! Won +${payout}g!`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'coin' };
    }

    f.coinStreak = 0;
    const hit = encounter === 'chest' ? 14 : 10;
    state.hp = Math.max(8, state.hp - hit);
    state.gold = Math.max(0, state.gold - 15);
    state.lastFeedback = `TAILS! Streak broke — lost 15g & ${hit} HP.`;
    return { handled: true, feedback: state.lastFeedback, sfx: 'hit' };
  }

  if (verb === 'skull_push') {
    f.affinity.skull += 1;
    if (f.skulls < f.maxSkulls) {
      f.skulls += 1;
      f.skullStreak += 1;
      const twist = SKULL_TWISTS[f.skulls - 1] ?? `TWIST ${f.skulls}: Stakes Amplified`;
      if (!f.activeRuleTwists.includes(twist)) f.activeRuleTwists.push(twist);
      const advance = 60 + f.skulls * 20;
      state.gold += advance;
      state.dragon.shield = Math.max(100, state.dragon.shield - 75);
      unlock(`SKULL CHECKPOINT ${f.skulls}/${f.maxSkulls}!`, `${twist} (+${advance}g)`);
      state.lastFeedback = `Pushed to Skull ${f.skulls}/${f.maxSkulls}! +${advance}g. ${twist}`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
    }
    const relic = awardNextRelic(state);
    state.gold += 140;
    unlock('MAX SKULL OVERCHARGE!', relic ? `Relic: ${relic} + 140g` : '+140g Jackpot!');
    state.lastFeedback = `Overcharged at 5/5 Skulls! +140g${relic ? ` & Relic ${relic}` : ''}!`;
    return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
  }

  if (verb === 'skull_cashout') {
    const payout = Math.max(50, f.skulls * 85 + (f.relics.includes('GOLD MAGNET') ? 40 : 0));
    const relic = f.skulls >= 2 ? awardNextRelic(state) : null;
    state.gold += payout;
    const healed = state.maxHp - state.hp;
    state.hp = state.maxHp;
    f.skullStreak = 0;
    f.skulls = Math.max(0, f.skulls - 1);
    unlock('SKULL STREAK CASHED OUT!', `+${payout}g, +${healed} HP${relic ? `, ${relic}` : ''}`);
    state.lastFeedback = `Cashed out Skull Checkpoint for +${payout}g & Full Heal${relic ? ` + ${relic}` : ''}!`;
    return { handled: true, feedback: state.lastFeedback, sfx: 'coin' };
  }

  if (verb === 'chest_crack') {
    f.chestOpened = true;
    const success = deterministicUnit(f.actionNonce * 71 + f.skulls) + (f.relics.length * 0.08) > 0.42;
    if (success) {
      const loot = 95 + f.skulls * 30;
      state.gold += loot;
      const relic = awardNextRelic(state);
      unlock('CURSED CHEST LOOTED!', `+${loot}g${relic ? ` + Relic: ${relic}` : ''}`);
      state.lastFeedback = `Pried open the Cursed Chest! Found +${loot}g${relic ? ` & ${relic}` : ''}!`;
      return { handled: true, feedback: state.lastFeedback, sfx: 'fanfare' };
    }
    f.chestMimicRevealed = true;
    state.hp = Math.max(8, state.hp - 18);
    state.lastFeedback = 'MIMIC AMBUSH! The chest snapped back for 18 DMG!';
    return { handled: true, feedback: state.lastFeedback, sfx: 'hit' };
  }

  return { handled: false, feedback: '', sfx: 'confirm' };
}
