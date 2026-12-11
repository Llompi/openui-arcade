import type { Rect, SpriteId, ThemePalette } from '../renderer/types.ts';
import { SPRITES, drawSprite } from './sprites.ts';

export type EncounterKind = 'merchant' | 'dragon' | 'oracle' | 'chest' | 'skull';

export interface DungeonTransform {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export function getDungeonTransform(rect: Rect): DungeonTransform {
  const safeW = Math.max(1, rect.w);
  const safeH = Math.max(1, rect.h);
  const scale = Math.min(safeW / WORLD_W, safeH / WORLD_H);
  const drawnW = WORLD_W * scale;
  const drawnH = WORLD_H * scale;
  return {
    scale,
    offsetX: rect.x + (safeW - drawnW) / 2,
    offsetY: rect.y + (safeH - drawnH) / 2,
  };
}

export function worldToScreen(wx: number, wy: number, rect: Rect): { x: number; y: number } {
  const t = getDungeonTransform(rect);
  return {
    x: t.offsetX + wx * t.scale,
    y: t.offsetY + wy * t.scale,
  };
}

export function screenToWorld(sx: number, sy: number, rect: Rect): { x: number; y: number } {
  const t = getDungeonTransform(rect);
  const inv = t.scale > 0 ? 1 / t.scale : 1;
  return {
    x: (sx - t.offsetX) * inv,
    y: (sy - t.offsetY) * inv,
  };
}

export interface ArenaEntity {
  id: string;
  sprite: SpriteId;
  x: number;
  y: number;
  label: string;
  encounter: EncounterKind;
}

export interface DecorProp {
  id: string;
  sprite: SpriteId;
  x: number;
  y: number;
}

export interface Ember {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface DungeonArenaState {
  px: number;
  py: number;
  facingLeft: boolean;
  entities: ArenaEntity[];
  embers: Ember[];
  props: DecorProp[];
  pillars: Rect[];
  moveTimeMs: number;
}

export const WORLD_W = 320;
export const WORLD_H = 240;
export const WALL_THICKNESS = 16;
export const TILE = 16;
export const PLAYER_SPEED = 96;
export const PLAYER_RADIUS = 7;
export const ENCOUNTER_RANGE = 38;
export const SPRITE_SCALE = 2;

export const MIN_X = WALL_THICKNESS + PLAYER_RADIUS;
export const MAX_X = WORLD_W - WALL_THICKNESS - PLAYER_RADIUS;
export const MIN_Y = WALL_THICKNESS + PLAYER_RADIUS;
export const MAX_Y = WORLD_H - WALL_THICKNESS - PLAYER_RADIUS;

const MAX_EMBERS = 42;

function hash2(x: number, y: number): number {
  let h = x * 374761393 + y * 668265263;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967295;
}

function circleRectOverlap(cx: number, cy: number, r: number, rect: Rect): boolean {
  const nx = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const ny = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nx;
  const dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

function spawnEmber(seed: number): Ember {
  const rx = hash2(seed, 1);
  const ry = hash2(seed, 7);
  const rv = hash2(seed, 13);
  const maxLife = 2.2 + hash2(seed, 21) * 2.4;
  return {
    x: WALL_THICKNESS + rx * (WORLD_W - WALL_THICKNESS * 2),
    y: WORLD_H - WALL_THICKNESS - ry * (WORLD_H - WALL_THICKNESS * 2),
    vx: (rv - 0.5) * 8,
    vy: -6 - hash2(seed, 29) * 10,
    life: maxLife,
    maxLife,
    size: 1 + Math.round(hash2(seed, 31)),
  };
}

export function createDungeonArena(): DungeonArenaState {
  const entities: ArenaEntity[] = [
    {
      id: 'npc-goblin',
      sprite: 'goblin',
      x: 66,
      y: 150,
      label: 'Goblin Merchant',
      encounter: 'merchant',
    },
    {
      id: 'npc-dragon',
      sprite: 'dragon',
      x: WORLD_W / 2,
      y: 84,
      label: 'Glitch Dragon Boss',
      encounter: 'dragon',
    },
    {
      id: 'npc-chest',
      sprite: 'chest',
      x: 108,
      y: 122,
      label: 'Cursed Chest',
      encounter: 'chest',
    },
    {
      id: 'npc-skull',
      sprite: 'skull',
      x: 212,
      y: 122,
      label: 'Skull Checkpoint',
      encounter: 'skull',
    },
    {
      id: 'npc-oracle',
      sprite: 'oracle',
      x: 254,
      y: 150,
      label: 'Guild Oracle',
      encounter: 'oracle',
    },
  ];

  const props: DecorProp[] = [
    { id: 'prop-torch-w', sprite: 'torch', x: 34, y: 64 },
    { id: 'prop-torch-e', sprite: 'torch', x: 286, y: 64 },
    { id: 'prop-torch-sw', sprite: 'torch', x: 34, y: 208 },
    { id: 'prop-torch-se', sprite: 'torch', x: 286, y: 208 },
  ];

  const embers: Ember[] = [];
  for (let i = 0; i < 18; i++) embers.push(spawnEmber(i));

  return {
    px: WORLD_W / 2,
    py: WORLD_H - 52,
    facingLeft: false,
    entities,
    embers,
    props,
    pillars: [
      { x: 72, y: 92, w: 16, h: 16 },
      { x: 232, y: 92, w: 16, h: 16 },
    ],
    moveTimeMs: 0,
  };
}

function updateEmbers(state: DungeonArenaState, dtSec: number): void {
  let seed = state.moveTimeMs * 1000;
  for (let i = state.embers.length - 1; i >= 0; i--) {
    const e = state.embers[i];
    e.life -= dtSec;
    e.x += e.vx * dtSec;
    e.y += e.vy * dtSec;
    if (e.life <= 0) {
      state.embers.splice(i, 1);
    }
  }
  while (state.embers.length < MAX_EMBERS) {
    seed += 17.13;
    state.embers.push(spawnEmber(Math.floor(seed) + state.embers.length));
  }
}

export function updateDungeonArena(
  state: DungeonArenaState,
  dtSec: number,
  input: { dx: number; dy: number },
): { nearbyEncounter: EncounterKind | null } {
  const dt = dtSec > 0 ? dtSec : 0;
  state.moveTimeMs += dt * 1000;

  let dx = input.dx;
  let dy = input.dy;
  const mag = Math.hypot(dx, dy);
  if (mag > 1) {
    dx /= mag;
    dy /= mag;
  }

  if (dx < 0) state.facingLeft = true;
  else if (dx > 0) state.facingLeft = false;

  const step = PLAYER_SPEED * dt;

  let nx = Math.max(MIN_X, Math.min(MAX_X, state.px + dx * step));
  if (state.pillars.some((p) => circleRectOverlap(nx, state.py, PLAYER_RADIUS, p))) nx = state.px;
  state.px = nx;

  let ny = Math.max(MIN_Y, Math.min(MAX_Y, state.py + dy * step));
  if (state.pillars.some((p) => circleRectOverlap(state.px, ny, PLAYER_RADIUS, p))) ny = state.py;
  state.py = ny;

  updateEmbers(state, dt);

  let nearbyEncounter: EncounterKind | null = null;
  let best = ENCOUNTER_RANGE;
  for (const ent of state.entities) {
    const d = Math.hypot(ent.x - state.px, ent.y - state.py);
    if (d < best) {
      best = d;
      nearbyEncounter = ent.encounter;
    }
  }

  return { nearbyEncounter };
}

function drawFloor(ctx: CanvasRenderingContext2D, theme: ThemePalette, timeMs: number): void {
  const tilesX = Math.ceil(WORLD_W / TILE);
  const tilesY = Math.ceil(WORLD_H / TILE);
  const stone = ['#232a41', '#1d2338', '#2a3149', '#262d45'];
  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      const h = hash2(tx, ty);
      ctx.fillStyle = stone[Math.floor(h * stone.length) % stone.length];
      ctx.fillRect(tx * TILE, ty * TILE, TILE, TILE);
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = '#11162a';
      ctx.fillRect(tx * TILE, ty * TILE + TILE - 2, TILE, 2);
      ctx.fillRect(tx * TILE + TILE - 2, ty * TILE, 2, TILE);
      ctx.globalAlpha = 1;
      if (h > 0.86) {
        ctx.fillStyle = theme.textMuted;
        ctx.globalAlpha = 0.22;
        ctx.fillRect(tx * TILE + 5, ty * TILE + 6, 3, 2);
        ctx.fillRect(tx * TILE + 9, ty * TILE + 9, 2, 3);
        ctx.globalAlpha = 1;
      }
    }
  }

  const pulse = 0.5 + 0.5 * Math.sin(timeMs / 260);
  const daisCx = WORLD_W / 2;
  const daisCy = 84;
  for (let i = 0; i < 6; i++) {
    const h = hash2(i, 99);
    const ang = h * Math.PI * 2;
    const rad = 30 + h * 46;
    const cx = daisCx + Math.cos(ang) * rad;
    const cy = daisCy + Math.sin(ang) * rad * 0.6;
    if (cy > 150) continue;
    ctx.globalAlpha = 0.35 + pulse * 0.35;
    ctx.fillStyle = theme.danger;
    ctx.fillRect(Math.round(cx), Math.round(cy), 3, 2);
    ctx.fillStyle = theme.accent;
    ctx.fillRect(Math.round(cx) + 2, Math.round(cy) + 1, 2, 2);
    ctx.globalAlpha = 1;
  }

  ctx.globalAlpha = 0.4 + pulse * 0.3;
  ctx.strokeStyle = theme.info;
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const baseX = daisCx - 40 + i * 24;
    ctx.beginPath();
    ctx.moveTo(baseX, daisCy + 12);
    ctx.lineTo(baseX + 6, daisCy + 26);
    ctx.lineTo(baseX - 2, daisCy + 40);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawWalls(ctx: CanvasRenderingContext2D): void {
  const brick = '#3a4260';
  const brickAlt = '#2f3550';
  const mortar = '#161a2b';
  const drawBrickBand = (x: number, y: number, w: number, h: number, vertical: boolean): void => {
    ctx.fillStyle = mortar;
    ctx.fillRect(x, y, w, h);
    const step = 16;
    if (vertical) {
      for (let yy = y; yy < y + h; yy += step) {
        ctx.fillStyle = Math.floor(yy / step) % 2 === 0 ? brick : brickAlt;
        ctx.fillRect(x, yy, w, step - 2);
      }
    } else {
      for (let xx = x; xx < x + w; xx += step) {
        ctx.fillStyle = Math.floor(xx / step) % 2 === 0 ? brick : brickAlt;
        ctx.fillRect(xx, y, step - 2, h);
      }
    }
  };
  drawBrickBand(0, 0, WORLD_W, WALL_THICKNESS, false);
  drawBrickBand(0, WORLD_H - WALL_THICKNESS, WORLD_W, WALL_THICKNESS, false);
  drawBrickBand(0, 0, WALL_THICKNESS, WORLD_H, true);
  drawBrickBand(WORLD_W - WALL_THICKNESS, 0, WALL_THICKNESS, WORLD_H, true);
}

function drawPillars(ctx: CanvasRenderingContext2D, state: DungeonArenaState): void {
  for (const p of state.pillars) {
    ctx.fillStyle = '#161a2b';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.fillStyle = '#4a5273';
    ctx.fillRect(p.x + 1, p.y + 1, p.w - 2, p.h - 2);
    ctx.fillStyle = '#666f95';
    ctx.fillRect(p.x + 2, p.y + 2, 3, p.h - 4);
    ctx.fillStyle = '#2c3149';
    ctx.fillRect(p.x + 1, p.y + p.h - 4, p.w - 2, 3);
  }
}

function drawTorchGlow(
  ctx: CanvasRenderingContext2D,
  state: DungeonArenaState,
  theme: ThemePalette,
  timeMs: number,
): void {
  for (const prop of state.props) {
    if (prop.sprite !== 'torch') continue;
    const flicker = 0.55 + 0.25 * Math.sin(timeMs / 120 + prop.x) + 0.1 * Math.sin(timeMs / 47 + prop.y);
    const grad = ctx.createRadialGradient(prop.x, prop.y - 24, 2, prop.x, prop.y - 24, 54);
    grad.addColorStop(0, theme.warning);
    grad.addColorStop(0.5, theme.accent);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalAlpha = Math.max(0.08, Math.min(0.5, flicker * 0.5));
    ctx.fillStyle = grad;
    ctx.save();
    ctx.beginPath();
    ctx.arc(prop.x, prop.y - 24, 54, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.globalAlpha = 1;
  }
}

function drawEmbers(ctx: CanvasRenderingContext2D, state: DungeonArenaState, theme: ThemePalette): void {
  for (const e of state.embers) {
    const a = Math.max(0, Math.min(1, e.life / e.maxLife));
    ctx.globalAlpha = a * 0.75;
    ctx.fillStyle = theme.warning;
    ctx.fillRect(Math.round(e.x), Math.round(e.y), e.size, e.size);
  }
  ctx.globalAlpha = 1;
}

function drawBadge(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  theme: ThemePalette,
  touchMode = false,
): void {
  const text = touchMode ? 'TAP TO ENGAGE' : '[E / SPACE] ENGAGE';
  ctx.save();
  ctx.font = '6px "Press Start 2P", monospace';
  const measured = typeof ctx.measureText === 'function' ? ctx.measureText(text).width : text.length * 7;
  const w = Math.min(WORLD_W - WALL_THICKNESS * 2 - 4, Math.max(84, Math.ceil(measured) + 12));
  const h = 14;
  const minBx = WALL_THICKNESS + 2;
  const maxBx = WORLD_W - WALL_THICKNESS - w - 2;
  const minBy = WALL_THICKNESS + 2;
  const maxBy = WORLD_H - WALL_THICKNESS - h - 2;
  const bx = Math.max(minBx, Math.min(maxBx, Math.round(x - w / 2)));
  const by = Math.max(minBy, Math.min(maxBy, Math.round(y - h)));
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
  ctx.fillStyle = theme.borderInner;
  ctx.fillRect(bx, by, w, h);
  ctx.fillStyle = theme.panelBg;
  ctx.fillRect(bx + 1, by + 1, w - 2, h - 2);
  ctx.fillStyle = theme.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, bx + w / 2, by + h / 2 + 1);
  ctx.restore();
}

export function drawDungeonArena(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  state: DungeonArenaState,
  theme: ThemePalette,
  timeMs: number,
  touchMode = false,
  omenColor?: string,
): void {
  const t = getDungeonTransform(rect);

  ctx.save();
  ctx.beginPath();
  ctx.rect(rect.x, rect.y, rect.w, rect.h);
  ctx.clip();

  // Fill outer letterbox/pillarbox bands cleanly with theme.bg + subtle stone trim
  ctx.fillStyle = theme.bg;
  ctx.fillRect(rect.x, rect.y, rect.w, rect.h);

  ctx.translate(t.offsetX, t.offsetY);
  ctx.scale(t.scale, t.scale);

  ctx.fillStyle = theme.bg;
  ctx.fillRect(0, 0, WORLD_W, WORLD_H);

  drawFloor(ctx, theme, timeMs);
  drawWalls(ctx);
  drawPillars(ctx, state);
  drawTorchGlow(ctx, state, theme, timeMs);

  if (omenColor) {
    ctx.save();
    ctx.globalAlpha = 0.08 + 0.04 * Math.sin(timeMs / 420);
    ctx.fillStyle = omenColor;
    ctx.fillRect(WALL_THICKNESS, WALL_THICKNESS, WORLD_W - WALL_THICKNESS * 2, WORLD_H - WALL_THICKNESS * 2);
    ctx.restore();
  }

  const frame: 0 | 1 = Math.floor(timeMs / 280) % 2 === 0 ? 0 : 1;

  interface Drawable {
    y: number;
    sprite: SpriteId;
    x: number;
    feetY: number;
    flip: boolean;
  }

  const drawables: Drawable[] = [];
  for (const prop of state.props) {
    drawables.push({ y: prop.y, sprite: prop.sprite, x: prop.x, feetY: prop.y, flip: false });
  }
  for (const ent of state.entities) {
    drawables.push({ y: ent.y, sprite: ent.sprite, x: ent.x, feetY: ent.y, flip: false });
  }
  drawables.push({ y: state.py, sprite: 'hero', x: state.px, feetY: state.py, flip: state.facingLeft });
  drawables.sort((a, b) => a.y - b.y);

  let nearby: ArenaEntity | null = null;
  let best = ENCOUNTER_RANGE;
  for (const ent of state.entities) {
    const d = Math.hypot(ent.x - state.px, ent.y - state.py);
    if (d < best) {
      best = d;
      nearby = ent;
    }
  }

  for (const ent of state.entities) {
    if (ent.encounter === 'chest' || ent.encounter === 'skull') {
      ctx.save();
      ctx.globalAlpha = 0.34 + 0.16 * Math.sin(timeMs / 240 + ent.x);
      ctx.strokeStyle = ent.encounter === 'skull' ? theme.danger : theme.warning;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(ent.x, ent.y - 4, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  for (const d of drawables) {
    const def = SPRITES[d.sprite];
    const drawX = d.x - (def.width * SPRITE_SCALE) / 2;
    const drawY = d.feetY - def.height * SPRITE_SCALE;
    drawSprite(ctx, d.sprite, drawX, drawY, SPRITE_SCALE, frame, d.flip);
  }

  drawEmbers(ctx, state, theme);

  if (nearby) {
    const def = SPRITES[nearby.sprite];
    const badgeY = nearby.y - def.height * SPRITE_SCALE - 10;
    drawBadge(ctx, nearby.x, badgeY, theme, touchMode);
  }

  ctx.restore();
}
