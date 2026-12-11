import { describe, it, expect } from 'vitest';
import { createParser, createStreamingParser } from '@openuidev/lang-core';
import { arcadeJSONSchema } from '../../renderer/spec.ts';
import { PLAYGROUND_PRESETS, REPLAY_SCENES, getReplayForAction } from '../replays.ts';

function streamParse(openui: string) {
  const streamer = createStreamingParser(arcadeJSONSchema, 'Stack');
  for (let i = 0; i < openui.length; i += 24) {
    streamer.push(openui.slice(i, i + 24), false);
  }
  return streamer.push('', true);
}

describe('REPLAY_SCENES', () => {
  const entries = Object.entries(REPLAY_SCENES);

  it('covers all expected scene ids', () => {
    const expected = [
      'merchant:init',
      'merchant:haggle',
      'merchant:buy',
      'dragon:init',
      'dragon:strike',
      'dragon:analyze',
      'oracle:init',
      'oracle:accept',
      'oracle:divine',
    ];
    for (const id of expected) {
      expect(REPLAY_SCENES[id], `missing scene ${id}`).toBeDefined();
    }
  });

  for (const [key, scene] of entries) {
    describe(key, () => {
      it('scene metadata is consistent', () => {
        expect(scene.id).toBe(key);
        expect(scene.title.length).toBeGreaterThan(0);
        expect(scene.jev.mode).toBe('replay');
        expect(scene.openui.length).toBeGreaterThan(0);
      });

      it('parses without errors or unresolved refs', () => {
        const result = createParser(arcadeJSONSchema, 'Stack').parse(scene.openui);
        expect(result.root).not.toBeNull();
        expect(result.meta.errors).toHaveLength(0);
        expect(result.meta.unresolved).toHaveLength(0);
      });

      it('streams chunk-by-chunk to a valid final tree', () => {
        const final = streamParse(scene.openui);
        expect(final.root).not.toBeNull();
        expect(final.meta.errors).toHaveLength(0);
      });
    });
  }
});

describe('PLAYGROUND_PRESETS', () => {
  it('provides four showcase snippets including Fate Deck', () => {
    expect(PLAYGROUND_PRESETS).toHaveLength(4);
    const names = PLAYGROUND_PRESETS.map((preset) => preset.name);
    expect(names).toContain('Fate Deck: Tarot + Dice + Coins + Skulls');
    expect(names).toContain('Hero Telemetry HUD');
    expect(names).toContain('Boss Threat Matrix');
    expect(names).toContain('Arcade Shop & Controls');
  });

  for (const preset of PLAYGROUND_PRESETS) {
    describe(preset.id, () => {
      it('preset metadata is complete', () => {
        expect(preset.id.length).toBeGreaterThan(0);
        expect(preset.name.length).toBeGreaterThan(0);
        expect(preset.description.length).toBeGreaterThan(0);
        expect(preset.openui.length).toBeGreaterThan(0);
      });

      it('parses without errors or unresolved refs', () => {
        const result = createParser(arcadeJSONSchema, 'Stack').parse(preset.openui);
        expect(result.root).not.toBeNull();
        expect(result.meta.errors).toHaveLength(0);
        expect(result.meta.unresolved).toHaveLength(0);
      });

      it('streams chunk-by-chunk to a valid final tree', () => {
        const final = streamParse(preset.openui);
        expect(final.root).not.toBeNull();
        expect(final.meta.errors).toHaveLength(0);
      });
    });
  }
});

describe('getReplayForAction', () => {
  it('routes merchant verbs deterministically', () => {
    expect(getReplayForAction('merchant', 'buy')).toBe(REPLAY_SCENES['merchant:buy']);
    expect(getReplayForAction('merchant', 'BUY')).toBe(REPLAY_SCENES['merchant:buy']);
    expect(getReplayForAction('merchant', 'haggle')).toBe(REPLAY_SCENES['merchant:haggle']);
    expect(getReplayForAction('merchant', 'offer')).toBe(REPLAY_SCENES['merchant:haggle']);
    expect(getReplayForAction('merchant', 'leave')).toBe(REPLAY_SCENES['merchant:init']);
    expect(getReplayForAction('merchant', 'unknown')).toBe(REPLAY_SCENES['merchant:init']);
  });

  it('routes dragon verbs deterministically', () => {
    expect(getReplayForAction('dragon', 'strike')).toBe(REPLAY_SCENES['dragon:strike']);
    expect(getReplayForAction('dragon', 'attack')).toBe(REPLAY_SCENES['dragon:strike']);
    expect(getReplayForAction('dragon', 'analyze')).toBe(REPLAY_SCENES['dragon:analyze']);
    expect(getReplayForAction('dragon', 'scan')).toBe(REPLAY_SCENES['dragon:analyze']);
    expect(getReplayForAction('dragon', 'flee')).toBe(REPLAY_SCENES['dragon:init']);
  });

  it('routes oracle verbs deterministically', () => {
    expect(getReplayForAction('oracle', 'accept')).toBe(REPLAY_SCENES['oracle:accept']);
    expect(getReplayForAction('oracle', 'divine')).toBe(REPLAY_SCENES['oracle:divine']);
    expect(getReplayForAction('oracle', 'scry')).toBe(REPLAY_SCENES['oracle:divine']);
    expect(getReplayForAction('oracle', 'wait')).toBe(REPLAY_SCENES['oracle:init']);
  });

  it('defaults to <encounter>:init and matches the encounter', () => {
    expect(getReplayForAction('merchant', '').encounter).toBe('merchant');
    expect(getReplayForAction('dragon', '').id).toBe('dragon:init');
    expect(getReplayForAction('oracle', '').id).toBe('oracle:init');
  });

  it('is deterministic across repeated calls', () => {
    const first = getReplayForAction('dragon', 'strike');
    const second = getReplayForAction('dragon', 'strike');
    expect(first).toBe(second);
  });
});
