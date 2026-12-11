import type { JevQuestionAnswer } from '../renderer/types.ts';
import {
  createInitialFateProfile,
  resolveFateAction,
  type FateProfile,
} from './fateDirector.ts';
import type { EncounterKind } from './tilemap.ts';

export type BlessingKind = 'none' | 'flame' | 'shadow' | 'aegis';
export type QuestStep = 1 | 2 | 3 | 4;

export interface AvailableActionSpec {
  label: string;
  verb: string;
  target: string;
  payload: string;
  variant: 'primary' | 'secondary' | 'danger' | 'ghost';
}

export interface GameProgressState {
  questStep: QuestStep;
  level: number;
  xp: number;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  gold: number;
  blessing: BlessingKind;
  inventory: {
    firebrandBlade: boolean;
    aegisBuckler: boolean;
    voidLance: boolean;
    elixirs: number;
  };
  secretVaultUnlocked: boolean;
  dragon: {
    hp: number;
    maxHp: number;
    shield: number;
    maxShield: number;
    defeated: boolean;
    nextIntent: 'breath' | 'parry' | 'enrage';
  };
  turnLog: Array<{ turn: string; dealt: number; taken: number }>;
  unlockToast: { title: string; subtitle: string; untilMs: number } | null;
  lastFeedback: string;
  fate: FateProfile;
  stats: {
    jevDecisions: number;
    uiScreensStreamed: number;
    turnsTaken: number;
    goldSpent: number;
  };
}

export function createInitialProgress(): GameProgressState {
  return {
    questStep: 1,
    level: 1,
    xp: 0,
    hp: 100,
    maxHp: 100,
    mp: 50,
    maxMp: 50,
    gold: 145,
    blessing: 'none',
    inventory: {
      firebrandBlade: false,
      aegisBuckler: false,
      voidLance: false,
      elixirs: 1,
    },
    secretVaultUnlocked: false,
    dragon: {
      hp: 1800,
      maxHp: 1800,
      shield: 600,
      maxShield: 600,
      defeated: false,
      nextIntent: 'breath',
    },
    turnLog: [],
    unlockToast: null,
    lastFeedback: 'Tap Oracle (Tarot), Goblin Shop (Coins/Dice), Chest, or Skull Altar!',
    fate: createInitialFateProfile(),
    stats: {
      jevDecisions: 0,
      uiScreensStreamed: 0,
      turnsTaken: 0,
      goldSpent: 0,
    },
  };
}

export function getQuestObjective(state: GameProgressState): {
  stepLabel: string;
  shortLabel: string;
  recommendedEncounter: EncounterKind | null;
} {
  switch (state.questStep) {
    case 1:
      return {
        stepLabel: 'QUEST 1/3: VISIT GUILD ORACLE FOR BLESSING (+100g)',
        shortLabel: 'Q1/3: VISIT ORACLE',
        recommendedEncounter: 'oracle',
      };
    case 2:
      return {
        stepLabel: 'QUEST 2/3: GEAR UP AT GOBLIN SHOP',
        shortLabel: 'Q2/3: BUY GEAR',
        recommendedEncounter: 'merchant',
      };
    case 3:
      return {
        stepLabel: 'QUEST 3/3: SLAY THE GLITCH DRAGON',
        shortLabel: 'Q3/3: SLAY DRAGON',
        recommendedEncounter: 'dragon',
      };
    case 4:
    default:
      return {
        stepLabel: `* VICTORY! LV ${state.level} DRAGONSLAYER`,
        shortLabel: `* VICTORY! LV ${state.level}`,
        recommendedEncounter: null,
      };
  }
}

export function getShopPrices(state: GameProgressState): {
  firebrand: number;
  buckler: number;
  elixir: number;
  voidLance: number;
  discountPct: number;
} {
  let discountPct = 0;
  if (state.blessing === 'shadow') discountPct += 25;
  if (state.secretVaultUnlocked) discountPct += 25;
  const mult = Math.max(0.5, 1 - discountPct / 100);
  return {
    firebrand: Math.round(90 * mult),
    buckler: Math.round(70 * mult),
    elixir: Math.round(35 * mult),
    voidLance: Math.round(160 * mult),
    discountPct,
  };
}

export function getAvailableActions(
  state: GameProgressState,
  encounter: EncounterKind,
): AvailableActionSpec[] {
  if (encounter === 'chest') {
    return [
      { label: 'PICK LOCK (DICE)', verb: 'dice_roll', target: 'chest', payload: 'lockpick', variant: 'primary' },
      { label: 'PRY CHEST', verb: 'chest_crack', target: 'chest', payload: 'pry', variant: 'danger' },
      { label: 'FLIP MIMIC COIN', verb: 'coin_flip', target: 'chest', payload: 'wager', variant: 'secondary' },
      { label: 'BACK TO DUNGEON', verb: 'leave', target: 'chest', payload: 'none', variant: 'ghost' },
    ];
  }

  if (encounter === 'skull') {
    return [
      { label: 'DRAW BLOOD TAROT', verb: 'tarot_pick', target: 'death', payload: state.fate.skulls >= 2 ? 'reversed' : 'upright', variant: 'primary' },
      { label: 'BACK TO DUNGEON', verb: 'leave', target: 'skull', payload: 'none', variant: 'ghost' },
    ];
  }

  if (encounter === 'oracle') {
    return [
      { label: 'FLAME SIGIL (+40% FIRE)', verb: 'bless', target: 'oracle', payload: 'flame', variant: 'secondary' },
      { label: 'ROLL FATE DICE', verb: 'dice_roll', target: 'oracle', payload: 'omen', variant: 'primary' },
      { label: 'BACK TO DUNGEON', verb: 'leave', target: 'oracle', payload: 'none', variant: 'ghost' },
    ];
  }

  if (encounter === 'merchant') {
    const prices = getShopPrices(state);
    const list: AvailableActionSpec[] = [];
    if (!state.inventory.firebrandBlade) {
      list.push({
        label: `FIREBRAND (${prices.firebrand}g)`,
        verb: 'buy',
        target: 'firebrand',
        payload: String(prices.firebrand),
        variant: 'primary',
      });
    }
    if (!state.inventory.aegisBuckler) {
      list.push({
        label: `BUCKLER (${prices.buckler}g)`,
        verb: 'buy',
        target: 'buckler',
        payload: String(prices.buckler),
        variant: 'secondary',
      });
    }
    if (state.secretVaultUnlocked && !state.inventory.voidLance) {
      list.push({
        label: `VOID LANCE (${prices.voidLance}g)`,
        verb: 'buy',
        target: 'void-lance',
        payload: String(prices.voidLance),
        variant: 'primary',
      });
    }
    list.push({
      label: `ELIXIR (${prices.elixir}g)`,
      verb: 'buy',
      target: 'elixir',
      payload: String(prices.elixir),
      variant: 'secondary',
    });
    if (!state.secretVaultUnlocked) {
      list.push({
        label: 'HAGGLE VAULT',
        verb: 'haggle',
        target: 'merchant',
        payload: 'vault',
        variant: 'secondary',
      });
    }
    list.push({ label: 'BACK TO DUNGEON', verb: 'leave', target: 'merchant', payload: 'none', variant: 'ghost' });
    return list;
  }

  // Dragon encounter
  if (state.dragon.defeated) {
    return [
      { label: 'NEW GAME+', verb: 'new-game', target: 'dungeon', payload: 'reset', variant: 'primary' },
      { label: 'BACK TO DUNGEON', verb: 'leave', target: 'dragon', payload: 'none', variant: 'ghost' },
    ];
  }

  const combat: AvailableActionSpec[] = [];
  if (state.inventory.voidLance) {
    combat.push({
      label: 'VOID LANCE (1100)',
      verb: 'void-lance',
      target: 'dragon',
      payload: 'void',
      variant: 'primary',
    });
  }
  if (state.inventory.firebrandBlade) {
    combat.push({
      label: 'FIRE SLASH (650+)',
      verb: 'fire-slash',
      target: 'dragon',
      payload: 'fire',
      variant: 'primary',
    });
  }
  combat.push({
    label: 'STRIKE (250)',
    verb: 'strike',
    target: 'dragon',
    payload: 'melee',
    variant: state.inventory.firebrandBlade || state.inventory.voidLance ? 'secondary' : 'primary',
  });
  if (state.inventory.aegisBuckler) {
    combat.push({
      label: 'MIRROR GUARD',
      verb: 'mirror-guard',
      target: 'hero',
      payload: 'shield',
      variant: 'secondary',
    });
  }
  if (state.inventory.elixirs > 0 && state.hp < state.maxHp) {
    combat.push({
      label: `ELIXIR x${state.inventory.elixirs}`,
      verb: 'elixir',
      target: 'hero',
      payload: 'heal',
      variant: 'secondary',
    });
  }
  combat.push({ label: 'RETREAT', verb: 'leave', target: 'dragon', payload: 'none', variant: 'ghost' });
  return combat;
}

export interface ActionResolution {
  feedback: string;
  unlocked?: { title: string; subtitle: string };
  sfx: 'coin' | 'hit' | 'fanfare' | 'confirm';
}

export function applyGameAction(
  state: GameProgressState,
  encounter: EncounterKind,
  verbRaw: string,
  targetRaw: string,
  payloadRaw: string,
  jevAnswers?: Record<string, JevQuestionAnswer>,
  nowMs = Date.now(),
): ActionResolution {
  const verb = verbRaw.trim().toLowerCase();
  const target = targetRaw.trim().toLowerCase();
  const payload = payloadRaw.trim().toLowerCase();

  const triggerUnlock = (title: string, subtitle: string): { title: string; subtitle: string } => {
    state.unlockToast = { title, subtitle, untilMs: nowMs + 3400 };
    return { title, subtitle };
  };

  // Non-linear Fate & Chance mechanics (Tarot, Dice, Coin, Skull Checkpoints, Cursed Chest)
  const fateResult = resolveFateAction(state, encounter, verb, target, payload, nowMs);
  if (fateResult.handled) {
    return {
      feedback: fateResult.feedback,
      unlocked: state.unlockToast ? { title: state.unlockToast.title, subtitle: state.unlockToast.subtitle } : undefined,
      sfx: fateResult.sfx,
    };
  }

  // Oracle actions
  if (encounter === 'oracle') {
    if (verb === 'bless' || verb === 'accept') {
      const pick: BlessingKind =
        payload === 'shadow' || target === 'shadow'
          ? 'shadow'
          : payload === 'aegis' || target === 'aegis'
            ? 'aegis'
            : 'flame';
      const firstTime = state.blessing === 'none';
      state.blessing = pick;
      if (firstTime) {
        state.gold += 100;
        state.xp += 100;
        if (pick === 'aegis') {
          state.maxHp += 40;
          state.hp = state.maxHp;
        }
        if (state.questStep < 2) state.questStep = 2;
      }
      const label =
        pick === 'flame'
          ? 'FLAME SIGIL (+40% Fire DMG)'
          : pick === 'shadow'
            ? 'SHADOW COIN (-25% Shop Prices)'
            : 'AEGIS WARD (+40 Max HP)';
      const unlocked = triggerUnlock('BLESSING UNLOCKED!', `${label} + 100g Quest Advance`);
      state.lastFeedback = `Claimed ${label}${firstTime ? ' and +100g' : ''}! Next: Gear up at the Goblin Shop.`;
      return { feedback: state.lastFeedback, unlocked, sfx: 'fanfare' };
    }

    if (verb === 'divine' || verb === 'scry') {
      state.xp += 25;
      state.lastFeedback =
        'Oracle Prophecy: Fire Slash shatters the Glitch Dragon shield! Stock up at the Goblin Shop.';
      return { feedback: state.lastFeedback, sfx: 'confirm' };
    }
  }

  // Merchant actions
  if (encounter === 'merchant') {
    const prices = getShopPrices(state);

    if (verb === 'haggle' || verb === 'sweeten' || verb === 'charm' || verb === 'bid') {
      const discountProb = jevAnswers?.discount_ok?.noul ?? 0.65;
      const trustScore = jevAnswers?.trust?.score ?? 1.8;
      const moodChoice = jevAnswers?.mood?.choice ?? 'generous';
      const success = state.secretVaultUnlocked || discountProb >= 0.45 || trustScore >= 1.5 || moodChoice === 'generous';

      if (success && !state.secretVaultUnlocked) {
        state.secretVaultUnlocked = true;
        state.xp += 75;
        const unlocked = triggerUnlock('SECRET VAULT UNLOCKED!', 'Void Lance revealed + 25% OFF all wares!');
        state.lastFeedback =
          'Grix grinned and opened the Secret Vault! Void Lance is now for sale at 25% off.';
        return { feedback: state.lastFeedback, unlocked, sfx: 'fanfare' };
      }
      state.lastFeedback = state.secretVaultUnlocked
        ? 'Secret Vault is already open — grab the Void Lance before facing the Dragon!'
        : 'Grix squinted and held firm. Try sweetening the deal or buying an item first.';
      return { feedback: state.lastFeedback, sfx: 'confirm' };
    }

    if (verb === 'buy' || verb === 'purchase') {
      const item =
        target.includes('void') || payload.includes('void')
          ? 'void-lance'
          : target.includes('buckler') || target.includes('shield') || payload.includes('buckler')
            ? 'buckler'
            : target.includes('elixir') || target.includes('potion') || payload.includes('elixir')
              ? 'elixir'
              : 'firebrand';

      const cost =
        item === 'void-lance'
          ? prices.voidLance
          : item === 'buckler'
            ? prices.buckler
            : item === 'elixir'
              ? prices.elixir
              : prices.firebrand;

      if (state.gold < cost) {
        state.lastFeedback = `Not enough gold! Need ${cost}g (you have ${state.gold}g).`;
        return { feedback: state.lastFeedback, sfx: 'confirm' };
      }

      state.gold -= cost;
      state.stats.goldSpent += cost;
      state.xp += 60;

      if (item === 'firebrand') {
        state.inventory.firebrandBlade = true;
        if (state.questStep < 3) state.questStep = 3;
        const unlocked = triggerUnlock('SKILL UNLOCKED: FIRE SLASH!', 'Deals 650+ DMG & pierces Boss Shield');
        state.lastFeedback = `Bought Firebrand Blade for ${cost}g! Fire Slash unlocked — ready for Glitch Dragon!`;
        return { feedback: state.lastFeedback, unlocked, sfx: 'coin' };
      }
      if (item === 'buckler') {
        state.inventory.aegisBuckler = true;
        if (state.questStep < 3) state.questStep = 3;
        const unlocked = triggerUnlock('SKILL UNLOCKED: MIRROR GUARD!', 'Blocks 90% DMG & reflects 320 DMG');
        state.lastFeedback = `Bought Aegis Buckler for ${cost}g! Mirror Guard unlocked.`;
        return { feedback: state.lastFeedback, unlocked, sfx: 'coin' };
      }
      if (item === 'void-lance') {
        state.inventory.voidLance = true;
        if (state.questStep < 3) state.questStep = 3;
        const unlocked = triggerUnlock('MYTHIC UNLOCK: VOID LANCE!', 'Massive 1100 CRIT DMG vs Glitch Dragon');
        state.lastFeedback = `Bought Mythic Void Lance for ${cost}g! Glitch Dragon won't survive this.`;
        return { feedback: state.lastFeedback, unlocked, sfx: 'fanfare' };
      }

      state.inventory.elixirs += 1;
      state.hp = Math.min(state.maxHp, state.hp + 20);
      state.lastFeedback = `Bought Elixir for ${cost}g (+20 HP & +1 Elixir in bag).`;
      return { feedback: state.lastFeedback, sfx: 'coin' };
    }
  }

  // Dragon actions
  if (encounter === 'dragon') {
    if (verb === 'new-game') {
      const nextLevel = state.level;
      const fresh = createInitialProgress();
      Object.assign(state, fresh);
      state.level = nextLevel;
      state.gold = 180;
      const unlocked = triggerUnlock('NEW GAME+ STARTED!', `LV ${state.level} Hero • Bonus 180g`);
      state.lastFeedback = 'Fresh dungeon run started! Visit the Guild Oracle for a new Blessing.';
      return { feedback: state.lastFeedback, unlocked, sfx: 'fanfare' };
    }

    if (state.dragon.defeated) {
      state.lastFeedback = 'The Glitch Dragon is already defeated! Tap NEW GAME+ to play again.';
      return { feedback: state.lastFeedback, sfx: 'confirm' };
    }

    if (verb === 'elixir' && state.inventory.elixirs > 0) {
      state.inventory.elixirs -= 1;
      const healed = Math.min(state.maxHp - state.hp, 60);
      state.hp = Math.min(state.maxHp, state.hp + 60);
      state.stats.turnsTaken += 1;
      state.turnLog.push({ turn: `T${state.stats.turnsTaken}`, dealt: 0, taken: 0 });
      state.lastFeedback = `Drank Elixir and restored +${healed} HP! (${state.inventory.elixirs} left)`;
      return { feedback: state.lastFeedback, sfx: 'coin' };
    }

    state.stats.turnsTaken += 1;
    let dealt = 250;
    let shieldBreak = 150;
    let guardFactor = 1;
    let reflectDmg = 0;

    if (verb === 'void-lance' && state.inventory.voidLance) {
      dealt = 1100;
      shieldBreak = 600;
    } else if ((verb === 'fire-slash' || payload === 'fire') && state.inventory.firebrandBlade) {
      const flameMult = state.blessing === 'flame' ? 1.4 : 1;
      dealt = Math.round(650 * flameMult);
      shieldBreak = 450;
    } else if (verb === 'mirror-guard' || verb === 'guard' || verb === 'brace') {
      guardFactor = 0.1;
      reflectDmg = 320;
      dealt = reflectDmg;
      shieldBreak = 200;
    }

    // Apply damage to Shield first, then HP (Fire/Void also bleed directly into HP)
    const prevShield = state.dragon.shield;
    state.dragon.shield = Math.max(0, state.dragon.shield - shieldBreak);
    const hpDamage = prevShield > 0 && verb === 'strike' ? Math.round(dealt * 0.65) : dealt;
    state.dragon.hp = Math.max(0, state.dragon.hp - hpDamage);

    // Determine Boss counter-attack from Jev tactic
    const tactic = jevAnswers?.tactic?.choice;
    state.dragon.nextIntent =
      tactic === 'breath' || tactic === 'parry' || tactic === 'enrage'
        ? tactic
        : state.dragon.hp < 700
          ? 'enrage'
          : 'breath';

    const rawIncoming =
      state.dragon.nextIntent === 'enrage' ? 32 : state.dragon.nextIntent === 'breath' ? 24 : 14;
    const bucklerMult = state.inventory.aegisBuckler ? 0.75 : 1;
    const taken = state.dragon.hp === 0 ? 0 : Math.max(2, Math.round(rawIncoming * guardFactor * bucklerMult));
    state.hp = Math.max(12, state.hp - taken); // Keep playable hero alive cleanly in demo

    state.turnLog.push({ turn: `T${state.stats.turnsTaken}`, dealt: hpDamage, taken });
    if (state.turnLog.length > 6) state.turnLog.shift();

    if (state.dragon.hp === 0) {
      state.dragon.defeated = true;
      state.questStep = 4;
      state.level += 1;
      state.xp += 500;
      state.gold += 300;
      const unlocked = triggerUnlock(
        `VICTORY! LV ${state.level} UNLOCKED!`,
        '+300g Loot & Crown of Silicon earned!',
      );
      state.lastFeedback = `Glitch Dragon defeated in ${state.stats.turnsTaken} turns! You earned +300g and leveled up to LV ${state.level}!`;
      return { feedback: state.lastFeedback, unlocked, sfx: 'fanfare' };
    }

    state.lastFeedback =
      reflectDmg > 0
        ? `Mirror Guard blocked 90% and reflected ${reflectDmg} DMG! Boss hit for ${taken}.`
        : `You dealt ${hpDamage} DMG! Boss (${state.dragon.nextIntent.toUpperCase()}) hit you for ${taken}.`;
    return { feedback: state.lastFeedback, sfx: 'hit' };
  }

  state.lastFeedback = 'Explore the dungeon or tap any NPC.';
  return { feedback: state.lastFeedback, sfx: 'confirm' };
}
