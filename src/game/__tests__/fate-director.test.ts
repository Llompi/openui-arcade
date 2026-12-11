import { describe, expect, it } from 'vitest';
import { createParser } from '@openuidev/lang-core';
import { arcadeJSONSchema } from '../../renderer/spec.ts';
import {
  buildRecursiveJevPayload,
  getEvolvedCoinSpec,
  getEvolvedDiceSpec,
  ingestJevDecision,
  synthesizeOfflineJevAnswers,
} from '../fateDirector.ts';
import { applyGameAction, createInitialProgress } from '../progression.ts';
import { buildDynamicScene } from '../replays.ts';

function parseOpenUI(source: string) {
  return createParser(arcadeJSONSchema, 'Stack').parse(source);
}

describe('Recursive Jev-on-Jev Fate Director', () => {
  it('accumulates jevChain history and feeds prior judgments into subsequent Jev payloads', () => {
    const state = createInitialProgress();
    expect(state.fate.jevChain).toHaveLength(0);

    const a1 = synthesizeOfflineJevAnswers(state, 'oracle', 'tarot_pick');
    ingestJevDecision(state, 'oracle', a1, 1000);
    expect(state.fate.jevChain).toHaveLength(1);

    applyGameAction(state, 'merchant', 'coin_flip', 'merchant', 'wager', a1, 1500);
    const a2 = synthesizeOfflineJevAnswers(state, 'merchant', 'coin_flip');
    ingestJevDecision(state, 'merchant', a2, 2000);
    expect(state.fate.jevChain).toHaveLength(2);

    const nextPayload = buildRecursiveJevPayload(state, 'dragon', 'dice_roll', 'strike');
    const chain = nextPayload.state.previousJevChain as unknown[];
    expect(Array.isArray(chain)).toBe(true);
    expect(chain).toHaveLength(2);
    expect(Object.keys(nextPayload.questions)).toEqual([
      'omen',
      'escalation',
      'twist',
      'deepen_craft',
    ]);
  });

  it('evolves Dice craft tier (1 -> 2 -> 3) and grows dice count on repeated dice play', () => {
    const state = createInitialProgress();
    expect(state.fate.craftTier.dice).toBe(1);
    expect(getEvolvedDiceSpec(state.fate)).toHaveLength(2);

    applyGameAction(state, 'merchant', 'dice_roll', 'merchant', 'haggle', undefined, 1000);
    applyGameAction(state, 'chest', 'dice_roll', 'chest', 'lockpick', undefined, 1200);
    expect(state.fate.craftTier.dice).toBe(2);
    expect(getEvolvedDiceSpec(state.fate)).toHaveLength(3);

    applyGameAction(state, 'dragon', 'dice_roll', 'dragon', 'strike', undefined, 1400);
    applyGameAction(state, 'dragon', 'dice_roll', 'dragon', 'strike', undefined, 1600);
    expect(state.fate.craftTier.dice).toBe(3);
    const tier3Spec = getEvolvedDiceSpec(state.fate);
    expect(tier3Spec.length).toBeGreaterThanOrEqual(4);
    expect(tier3Spec.some((d) => d.cursed && d.sides === 20)).toBe(true);
  });

  it('evolves Coin craft tier (1 -> 2 -> 3) and Tarot tier (1 -> 2 -> 3) based on player preference', () => {
    const coinHero = createInitialProgress();
    expect(getEvolvedCoinSpec(coinHero.fate).count).toBe(1);
    applyGameAction(coinHero, 'merchant', 'coin_flip', 'merchant', 'wager', undefined, 1000);
    applyGameAction(coinHero, 'merchant', 'coin_flip', 'merchant', 'wager', undefined, 1200);
    expect(coinHero.fate.craftTier.coin).toBe(2);
    expect(getEvolvedCoinSpec(coinHero.fate).count).toBe(2);

    applyGameAction(coinHero, 'chest', 'coin_flip', 'chest', 'wager', undefined, 1400);
    applyGameAction(coinHero, 'dragon', 'coin_flip', 'dragon', 'strike', undefined, 1600);
    expect(coinHero.fate.craftTier.coin).toBe(3);
    expect(getEvolvedCoinSpec(coinHero.fate).count).toBe(3);

    const tarotHero = createInitialProgress();
    applyGameAction(tarotHero, 'oracle', 'tarot_pick', 'sun', 'upright', undefined, 1000);
    applyGameAction(tarotHero, 'oracle', 'tarot_pick', 'wheel', 'upright', undefined, 1200);
    expect(tarotHero.fate.craftTier.tarot).toBe(2);
    applyGameAction(tarotHero, 'oracle', 'tarot_pick', 'moon', 'reversed', undefined, 1400);
    applyGameAction(tarotHero, 'oracle', 'tarot_pick', 'tower', 'reversed', undefined, 1600);
    expect(tarotHero.fate.craftTier.tarot).toBe(3);
    expect(tarotHero.fate.currentTarotIds.length).toBe(3);
  });

  it('pushes and cashes out Skull Checkpoints with rule twists and relics', () => {
    const state = createInitialProgress();
    state.hp = 50;
    const goldStart = state.gold;

    applyGameAction(state, 'skull', 'skull_push', 'skull', 'push', undefined, 1000);
    applyGameAction(state, 'skull', 'skull_push', 'skull', 'push', undefined, 1200);
    expect(state.fate.skulls).toBe(2);
    expect(state.fate.activeRuleTwists.length).toBe(2);

    const goldAfterPush = state.gold;
    expect(goldAfterPush).toBeGreaterThan(goldStart);

    applyGameAction(state, 'skull', 'skull_cashout', 'skull', 'cashout', undefined, 1400);
    expect(state.hp).toBe(state.maxHp);
    expect(state.gold).toBeGreaterThan(goldAfterPush);
    expect(state.fate.relics.length).toBeGreaterThanOrEqual(1);
    expect(state.fate.skullStreak).toBe(0);
  });

  it('generates zero-error OpenUI Lang scenes for all 5 encounters (oracle, merchant, chest, skull, dragon)', () => {
    const state = createInitialProgress();
    const encounters = ['oracle', 'merchant', 'chest', 'skull', 'dragon'] as const;
    for (const enc of encounters) {
      const answers = synthesizeOfflineJevAnswers(state, enc, 'init');
      ingestJevDecision(state, enc, answers, 1000);
      const scene = buildDynamicScene(state, enc, `Exploring ${enc}`, {
        model: 'typesafe-jev-system-1',
        latencyMs: 32,
        mode: 'replay',
        summary: 'test',
        answers,
      });
      const parsed = parseOpenUI(scene.openui);
      expect(parsed.root, `${enc} root failed to parse`).not.toBeNull();
      expect(parsed.meta.errors, `${enc} had parser errors`).toEqual([]);
      expect(parsed.meta.unresolved, `${enc} had unresolved refs`).toEqual([]);
      expect(scene.openui).not.toMatch(/Decision Confidence|Probabilities|Jev System-1/i);
    }
  });
});
