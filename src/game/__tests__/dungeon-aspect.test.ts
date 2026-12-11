import { describe, expect, it } from 'vitest';
import {
  WORLD_H,
  WORLD_W,
  createDungeonArena,
  getDungeonTransform,
  screenToWorld,
  worldToScreen,
} from '../tilemap.ts';

describe('dungeon aspect-ratio transform and interactive arena targets', () => {
  it('uses a uniform 1:1 scale and centers the dungeon on portrait 390x670 viewports', () => {
    const rect = { x: 0, y: 0, w: 390, h: 670 };
    const t = getDungeonTransform(rect);
    const expectedScale = Math.min(390 / WORLD_W, 670 / WORLD_H);

    expect(t.scale).toBeCloseTo(expectedScale, 5);
    expect(t.offsetX).toBeCloseTo((390 - WORLD_W * expectedScale) / 2, 5);
    expect(t.offsetY).toBeCloseTo((670 - WORLD_H * expectedScale) / 2, 5);

    const screenPt = worldToScreen(108, 122, rect);
    const worldPt = screenToWorld(screenPt.x, screenPt.y, rect);
    expect(Math.abs(worldPt.x - 108)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(worldPt.y - 122)).toBeLessThanOrEqual(0.5);
  });

  it('promotes the Cursed Chest and Skull Checkpoint into interactive entities', () => {
    const arena = createDungeonArena();
    const kinds = arena.entities.map((e) => e.encounter);
    expect(kinds).toContain('merchant');
    expect(kinds).toContain('dragon');
    expect(kinds).toContain('oracle');
    expect(kinds).toContain('chest');
    expect(kinds).toContain('skull');
  });
});
