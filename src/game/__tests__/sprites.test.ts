import { describe, expect, it, vi } from 'vitest';
import type { Rect, SpriteId, ThemePalette } from '../../renderer/types.ts';
import { SPRITES, drawSprite } from '../sprites.ts';
import {
  ENCOUNTER_RANGE,
  MAX_X,
  WORLD_H,
  WORLD_W,
  createDungeonArena,
  drawDungeonArena,
  updateDungeonArena,
} from '../tilemap.ts';

const ALL_SPRITE_IDS: SpriteId[] = [
  'hero',
  'goblin',
  'dragon',
  'oracle',
  'torch',
  'chest',
  'skull',
  'heart',
  'coin',
  'sword',
  'shield',
];

interface FillCall {
  x: number;
  y: number;
  w: number;
  h: number;
  style: string;
}

function createMockCtx(): { ctx: CanvasRenderingContext2D; fills: FillCall[] } {
  const fills: FillCall[] = [];
  const gradient = { addColorStop: vi.fn() };
  const ctx = {
    canvas: { width: 800, height: 600 },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    globalAlpha: 1,
    font: '8px monospace',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    fillRect: vi.fn((x: number, y: number, w: number, h: number) => {
      fills.push({ x, y, w, h, style: String(ctx.fillStyle) });
    }),
    strokeRect: vi.fn(),
    clearRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    clip: vi.fn(),
    beginPath: vi.fn(),
    rect: vi.fn(),
    arc: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    stroke: vi.fn(),
    fill: vi.fn(),
    closePath: vi.fn(),
    fillText: vi.fn(),
    createRadialGradient: vi.fn(() => gradient),
    createLinearGradient: vi.fn(() => gradient),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, fills };
}

const THEME: ThemePalette = {
  id: 'rpg16',
  name: '16-Bit RPG',
  bg: '#0c0e1c',
  panelBg: '#161b33',
  panelBgAlt: '#1e2547',
  borderOuter: '#070912',
  borderInner: '#f4c842',
  borderHighlight: '#fff3b0',
  text: '#f4f1de',
  textMuted: '#98a6d4',
  accent: '#f4c842',
  accentText: '#111324',
  success: '#5ce68a',
  warning: '#ffaa3b',
  danger: '#ff5263',
  info: '#54d2ff',
  chartPalette: ['#f4c842'],
  scanlineAlpha: 0.14,
  fontFamily: 'monospace',
};

const RECT: Rect = { x: 0, y: 0, w: WORLD_W, h: WORLD_H };

describe('SPRITES catalogue', () => {
  it('contains all 11 SpriteId entries', () => {
    for (const id of ALL_SPRITE_IDS) {
      expect(SPRITES[id]).toBeDefined();
      expect(SPRITES[id].id).toBe(id);
    }
    expect(Object.keys(SPRITES).sort()).toEqual([...ALL_SPRITE_IDS].sort());
  });

  it('has two animation frames for every sprite', () => {
    for (const id of ALL_SPRITE_IDS) {
      const def = SPRITES[id];
      expect(def.frames).toHaveLength(2);
      expect(def.frames[0].length).toBe(def.height);
      expect(def.frames[1].length).toBe(def.height);
    }
  });

  it('uses exact width per row and only palette keys (or ".")', () => {
    for (const id of ALL_SPRITE_IDS) {
      const def = SPRITES[id];
      for (const frame of def.frames) {
        expect(frame).toHaveLength(def.height);
        for (const row of frame) {
          expect(row.length).toBe(def.width);
          for (const ch of row) {
            if (ch === '.') continue;
            expect(def.palette[ch], `${id} missing palette key "${ch}"`).toBeDefined();
          }
        }
      }
    }
  });
});

describe('drawSprite', () => {
  it('renders opaque pixels without flip', () => {
    const { ctx, fills } = createMockCtx();
    drawSprite(ctx, 'heart', 10, 20, 2, 0, false);
    expect(fills.length).toBeGreaterThan(0);
    const opaque = SPRITES.sword.frames[0].join('').split('').filter((c) => c !== '.').length;
    expect(opaque).toBeGreaterThan(0);
    for (const f of fills) {
      expect(f.w).toBe(2);
      expect(f.h).toBe(2);
    }
  });

  it('mirrors pixels horizontally when flipX is true', () => {
    const a = createMockCtx();
    const b = createMockCtx();
    drawSprite(a.ctx, 'hero', 0, 0, 1, 0, false);
    drawSprite(b.ctx, 'hero', 0, 0, 1, 0, true);

    expect(a.fills.length).toBe(b.fills.length);
    const def = SPRITES.hero;
    for (let i = 0; i < a.fills.length; i++) {
      const left = a.fills[i];
      const right = b.fills[i];
      expect(right.x).toBe(def.width - 1 - left.x);
      expect(right.y).toBe(left.y);
      expect(right.style).toBe(left.style);
    }
  });

  it('skips transparent pixels and empty frames gracefully', () => {
    const { ctx, fills } = createMockCtx();
    drawSprite(ctx, 'coin', 0, 0, 1, 1, false);
    expect(fills.length).toBeGreaterThan(0);
  });
});

describe('createDungeonArena', () => {
  it('places the hero near center-south', () => {
    const state = createDungeonArena();
    expect(state.px).toBe(WORLD_W / 2);
    expect(state.py).toBeGreaterThan(WORLD_H / 2);
    expect(state.py).toBeLessThan(WORLD_H);
    expect(state.facingLeft).toBe(false);
  });

  it('places the three encounters at west / north / east', () => {
    const state = createDungeonArena();
    const merchant = state.entities.find((e) => e.encounter === 'merchant');
    const dragon = state.entities.find((e) => e.encounter === 'dragon');
    const oracle = state.entities.find((e) => e.encounter === 'oracle');
    expect(merchant).toBeDefined();
    expect(dragon).toBeDefined();
    expect(oracle).toBeDefined();
    expect(merchant!.x).toBeLessThan(WORLD_W / 2);
    expect(oracle!.x).toBeGreaterThan(WORLD_W / 2);
    expect(dragon!.y).toBeLessThan(WORLD_H / 2);
  });

  it('starts with decorative torches, interactive chest/skull altars, and embers', () => {
    const state = createDungeonArena();
    expect(state.props.some((p) => p.sprite === 'torch')).toBe(true);
    expect(state.entities.some((e) => e.sprite === 'chest' && e.encounter === 'chest')).toBe(true);
    expect(state.entities.some((e) => e.sprite === 'skull' && e.encounter === 'skull')).toBe(true);
    expect(state.embers.length).toBeGreaterThan(0);
  });
});

describe('updateDungeonArena', () => {
  it('clamps the player inside the arena walls', () => {
    const state = createDungeonArena();
    updateDungeonArena(state, 10, { dx: -1, dy: -1 });
    expect(state.px).toBeGreaterThanOrEqual(0);
    expect(state.py).toBeGreaterThanOrEqual(0);
    expect(state.px).toBeLessThanOrEqual(WORLD_W);
    expect(state.py).toBeLessThanOrEqual(WORLD_H);

    updateDungeonArena(state, 10, { dx: 1, dy: 1 });
    expect(state.px).toBeLessThanOrEqual(WORLD_W - 16);
    expect(state.py).toBeLessThanOrEqual(WORLD_H - 16);
    expect(state.px).toBe(MAX_X);
  });

  it('updates facing direction', () => {
    const state = createDungeonArena();
    updateDungeonArena(state, 0.1, { dx: -1, dy: 0 });
    expect(state.facingLeft).toBe(true);
    updateDungeonArena(state, 0.1, { dx: 1, dy: 0 });
    expect(state.facingLeft).toBe(false);
  });

  it('detects the nearest encounter by proximity', () => {
    const state = createDungeonArena();
    const merchant = state.entities.find((e) => e.encounter === 'merchant')!;
    state.px = merchant.x;
    state.py = merchant.y;
    const res = updateDungeonArena(state, 0.016, { dx: 0, dy: 0 });
    expect(res.nearbyEncounter).toBe('merchant');
  });

  it('returns null when no encounter is near', () => {
    const state = createDungeonArena();
    state.px = WORLD_W / 2;
    state.py = WORLD_H - 20;
    const res = updateDungeonArena(state, 0.016, { dx: 0, dy: 0 });
    expect(res.nearbyEncounter).toBeNull();
  });

  it('keeps embers alive with no gaps growing unbounded', () => {
    const state = createDungeonArena();
    for (let i = 0; i < 200; i++) updateDungeonArena(state, 0.05, { dx: 0, dy: 0 });
    expect(state.embers.length).toBeGreaterThan(0);
    expect(state.embers.length).toBeLessThanOrEqual(60);
    for (const e of state.embers) {
      expect(Number.isFinite(e.x)).toBe(true);
      expect(Number.isFinite(e.y)).toBe(true);
    }
  });

  it('uses proximity range for detection', () => {
    const state = createDungeonArena();
    const oracle = state.entities.find((e) => e.encounter === 'oracle')!;
    state.px = oracle.x;
    state.py = oracle.y + ENCOUNTER_RANGE + 20;
    const far = updateDungeonArena(state, 0.016, { dx: 0, dy: 0 });
    expect(far.nearbyEncounter).toBeNull();
  });
});

describe('drawDungeonArena', () => {
  it('renders tiles, props and sprites into the clipped rect', () => {
    const { ctx, fills } = createMockCtx();
    const state = createDungeonArena();
    drawDungeonArena(ctx, { x: 12, y: 8, w: WORLD_W, h: WORLD_H }, state, THEME, 1000);
    expect((ctx as unknown as { save: ReturnType<typeof vi.fn> }).save).toHaveBeenCalled();
    expect((ctx as unknown as { restore: ReturnType<typeof vi.fn> }).restore).toHaveBeenCalled();
    expect((ctx as unknown as { clip: ReturnType<typeof vi.fn> }).clip).toHaveBeenCalled();
    expect(fills.length).toBeGreaterThan(100);
    for (const f of fills) {
      expect(Number.isFinite(f.x)).toBe(true);
      expect(Number.isFinite(f.y)).toBe(true);
    }
  });

  it('draws the engage badge when an encounter is in range', () => {
    const { ctx } = createMockCtx();
    const state = createDungeonArena();
    const dragon = state.entities.find((e) => e.encounter === 'dragon')!;
    state.px = dragon.x;
    state.py = dragon.y + 20;
    drawDungeonArena(ctx, RECT, state, THEME, 500);
    expect((ctx as unknown as { fillText: ReturnType<typeof vi.fn> }).fillText).toHaveBeenCalled();
  });

  it('does not draw the badge when no encounter is near', () => {
    const { ctx } = createMockCtx();
    const state = createDungeonArena();
    state.px = WORLD_W / 2;
    state.py = WORLD_H - 20;
    drawDungeonArena(ctx, RECT, state, THEME, 500);
    expect((ctx as unknown as { fillText: ReturnType<typeof vi.fn> }).fillText).not.toHaveBeenCalled();
  });

  it('handles scaled rects and animation frames over time', () => {
    const { ctx } = createMockCtx();
    const state = createDungeonArena();
    const rect: Rect = { x: 0, y: 0, w: WORLD_W * 2, h: WORLD_H * 2 };
    expect(() => drawDungeonArena(ctx, rect, state, THEME, 0)).not.toThrow();
    expect(() => drawDungeonArena(ctx, rect, state, THEME, 300)).not.toThrow();
    expect(() => drawDungeonArena(ctx, rect, state, THEME, 600)).not.toThrow();
  });
});
