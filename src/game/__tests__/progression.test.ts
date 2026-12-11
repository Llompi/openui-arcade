import { describe, expect, it } from 'vitest';
import { createParser } from '@openuidev/lang-core';
import { arcadeJSONSchema } from '../../renderer/spec.ts';
import type { JevDecisionResult, JevQuestionAnswer } from '../../renderer/types.ts';
import {
  applyGameAction,
  createInitialProgress,
  getQuestObjective,
  getShopPrices,
  type GameProgressState,
} from '../progression.ts';
import { buildDynamicScene } from '../replays.ts';

function jev(answers: Record<string, JevQuestionAnswer> = {}): JevDecisionResult {
  return {
    model: 'typesafe-jev-system-1',
    latencyMs: 10,
    mode: 'replay',
    summary: 'test decision',
    answers,
  };
}

function parseScene(openui: string) {
  return createParser(arcadeJSONSchema, 'Stack').parse(openui);
}

function haggleAnswers(): Record<string, JevQuestionAnswer> {
  return { discount_ok: { type: 'noul', noul: 0.7 } };
}

function combatReadyState(): GameProgressState {
  const state = createInitialProgress();
  applyGameAction(state, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);
  applyGameAction(state, 'merchant', 'haggle', 'merchant', 'vault', haggleAnswers(), 1100);
  applyGameAction(state, 'merchant', 'buy', 'firebrand', String(getShopPrices(state).firebrand), undefined, 1200);
  applyGameAction(state, 'merchant', 'buy', 'void-lance', String(getShopPrices(state).voidLance), undefined, 1300);
  return state;
}

describe('initial state', () => {
  it('starts a fresh hero at quest step 1 with 145g and no blessing', () => {
    const state = createInitialProgress();
    expect(state.questStep).toBe(1);
    expect(state.gold).toBe(145);
    expect(state.blessing).toBe('none');
  });

  it('recommends the oracle as the first encounter', () => {
    const objective = getQuestObjective(createInitialProgress());
    expect(objective.recommendedEncounter).toBe('oracle');
    expect(objective.shortLabel).toBe('Q1/3: VISIT ORACLE');
  });
});

describe('act 1 :: oracle', () => {
  it('grants the flame blessing, +100g, quest advance and fanfare', () => {
    const state = createInitialProgress();
    const result = applyGameAction(state, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);

    expect(state.blessing).toBe('flame');
    expect(state.gold).toBe(245);
    expect(state.questStep).toBe(2);
    expect(state.unlockToast).not.toBeNull();
    expect(state.unlockToast?.untilMs).toBe(4400);
    expect(result.sfx).toBe('fanfare');
  });

  it('only advances the quest and pays out the first time', () => {
    const state = createInitialProgress();
    applyGameAction(state, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);
    const goldAfterFirst = state.gold;
    applyGameAction(state, 'oracle', 'bless', 'oracle', 'shadow', undefined, 2000);
    expect(state.gold).toBe(goldAfterFirst);
    expect(state.blessing).toBe('shadow');
    expect(state.questStep).toBe(2);
  });
});

describe('act 2 :: merchant', () => {
  it('opens the secret vault on a successful Jev haggle and discounts wares', () => {
    const state = createInitialProgress();
    applyGameAction(state, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);
    applyGameAction(state, 'merchant', 'haggle', 'merchant', 'vault', haggleAnswers(), 1100);

    expect(state.secretVaultUnlocked).toBe(true);

    const prices = getShopPrices(state);
    expect(prices.discountPct).toBeGreaterThanOrEqual(25);
    expect(prices.firebrand).toBe(68);
    expect(prices.voidLance).toBe(120);
  });

  it('deducts discounted gold and unlocks Fire Slash when buying firebrand', () => {
    const state = createInitialProgress();
    applyGameAction(state, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);
    applyGameAction(state, 'merchant', 'haggle', 'merchant', 'vault', haggleAnswers(), 1100);

    const firebrandCost = getShopPrices(state).firebrand;
    expect(firebrandCost).toBe(68);

    const goldBefore = state.gold;
    applyGameAction(state, 'merchant', 'buy', 'firebrand', String(firebrandCost), undefined, 1200);

    expect(state.gold).toBe(goldBefore - firebrandCost);
    expect(state.inventory.firebrandBlade).toBe(true);
    expect(state.questStep).toBe(3);
  });

  it('unlocks the void lance from the secret vault', () => {
    const state = combatReadyState();
    expect(state.inventory.voidLance).toBe(true);
  });
});

describe('act 3 :: glitch dragon', () => {
  it('fire-slash with flame blessing deals 910 and strips 450 shield', () => {
    const state = combatReadyState();
    const beforeHp = state.dragon.hp;
    const beforeShield = state.dragon.shield;

    const result = applyGameAction(state, 'dragon', 'fire-slash', 'dragon', 'fire');

    expect(beforeShield - state.dragon.shield).toBe(450);
    expect(beforeHp - state.dragon.hp).toBe(910);
    expect(state.dragon.hp).toBe(890);
    expect(state.dragon.shield).toBe(150);
    expect(result.feedback).toContain('910');
  });

  it('void-lance finishes the dragon, wins, levels up and adds +300g', () => {
    const state = combatReadyState();
    applyGameAction(state, 'dragon', 'fire-slash', 'dragon', 'fire');

    const goldBefore = state.gold;
    expect(state.level).toBe(1);

    const result = applyGameAction(state, 'dragon', 'void-lance', 'dragon', 'void');

    expect(state.dragon.hp).toBe(0);
    expect(state.dragon.defeated).toBe(true);
    expect(state.questStep).toBe(4);
    expect(state.level).toBe(2);
    expect(state.gold).toBe(goldBefore + 300);
    expect(state.unlockToast?.title).toContain('VICTORY');
    expect(result.sfx).toBe('fanfare');
  });

  it('new-game resets the dragon and quest while keeping level and 180g', () => {
    const state = combatReadyState();
    applyGameAction(state, 'dragon', 'fire-slash', 'dragon', 'fire');
    applyGameAction(state, 'dragon', 'void-lance', 'dragon', 'void');
    expect(state.dragon.defeated).toBe(true);

    const result = applyGameAction(state, 'dragon', 'new-game', 'dungeon', 'reset');

    expect(state.questStep).toBe(1);
    expect(state.dragon.hp).toBe(1800);
    expect(state.dragon.shield).toBe(600);
    expect(state.dragon.defeated).toBe(false);
    expect(state.level).toBe(2);
    expect(state.gold).toBe(180);
    expect(result.sfx).toBe('fanfare');
  });
});

describe('buildDynamicScene', () => {
  it('parses the oracle screen cleanly', () => {
    const scene = buildDynamicScene(createInitialProgress(), 'oracle', 'Seek the Oracle!', jev());
    const result = parseScene(scene.openui);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toHaveLength(0);
  });

  it('parses the merchant screen cleanly', () => {
    const state = combatReadyState();
    const scene = buildDynamicScene(state, 'merchant', 'Grix grins!', jev({ mood: { type: 'choice', choice: 'generous' } }));
    const result = parseScene(scene.openui);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toHaveLength(0);
  });

  it('parses the dragon combat screen cleanly', () => {
    const state = combatReadyState();
    applyGameAction(state, 'dragon', 'fire-slash', 'dragon', 'fire');
    applyGameAction(state, 'dragon', 'strike', 'dragon', 'melee');
    expect(state.dragon.defeated).toBe(false);
    const scene = buildDynamicScene(state, 'dragon', state.lastFeedback, jev());
    const result = parseScene(scene.openui);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toHaveLength(0);
  });

  it('parses the victory screen cleanly', () => {
    const state = combatReadyState();
    applyGameAction(state, 'dragon', 'fire-slash', 'dragon', 'fire');
    applyGameAction(state, 'dragon', 'void-lance', 'dragon', 'void');
    expect(state.dragon.defeated).toBe(true);

    const scene = buildDynamicScene(state, 'dragon', state.lastFeedback, jev());
    const result = parseScene(scene.openui);
    expect(result.root).not.toBeNull();
    expect(result.meta.errors).toHaveLength(0);
  });
});
