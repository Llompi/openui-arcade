import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { THEMES } from '../themes.ts';
import { ArcadeEngine } from '../../game/engine.ts';
import { applyGameAction } from '../../game/progression.ts';

interface TextDrawCall {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  width: number;
  align: CanvasTextAlign;
  fillStyle: string;
}

interface RectDrawCall {
  x: number;
  y: number;
  w: number;
  h: number;
  fillStyle: string;
}

function parseFontPx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 10;
}

function createBitmapMetricsCtx(): {
  ctx: CanvasRenderingContext2D;
  texts: TextDrawCall[];
  rects: RectDrawCall[];
} {
  const texts: TextDrawCall[] = [];
  const rects: RectDrawCall[] = [];
  const noop = vi.fn();

  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '10px monospace',
    textAlign: 'left' as CanvasTextAlign,
    textBaseline: 'top' as CanvasTextBaseline,
    save: noop,
    restore: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    rect: noop,
    clip: noop,
    translate: noop,
    scale: noop,
    fill: noop,
    stroke: noop,
    strokeRect: noop,
    fillRect(x: number, y: number, w: number, h: number) {
      rects.push({ x, y, w, h, fillStyle: String(ctx.fillStyle) });
    },
    fillText(text: string, x: number, y: number) {
      const fontSize = parseFontPx(ctx.font);
      texts.push({
        text,
        x,
        y,
        fontSize,
        width: text.length * fontSize,
        align: ctx.textAlign,
        fillStyle: String(ctx.fillStyle),
      });
    },
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    measureText(text: string) {
      const fontSize = parseFontPx(ctx.font);
      return { width: text.length * fontSize };
    },
  } as unknown as CanvasRenderingContext2D;

  return { ctx, texts, rects };
}

describe('P0/P1 visual invariants on iPhone 390px viewport', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('StatCard value text never overflows its box border on narrow mobile', () => {
    const renderer = new OpenUICanvasRenderer({ theme: 'rpg16' });
    renderer.setSource(
      [
        'root = Stack([row], 8)',
        'row = Row([s1, s2], 8)',
        's1 = StatCard("YOUR GOLD", "180g", "Spend Wisely", "accent")',
        's2 = StatCard("QUEST 1/3", "SEE THE ORACLE", "+100g Reward", "info")',
      ].join('\n'),
      true,
    );

    const { ctx, texts, rects } = createBitmapMetricsCtx();
    // 374px overlay width -> innerW ~330px -> each StatCard in Row is ~161px wide
    renderer.render(ctx, { x: 8, y: 10, w: 374, h: 620 }, 1000);

    // Find the StatCard outer rect containing "SEE THE ORACLE"
    const seeDraw = texts.find((t) => t.text.includes('SEE THE'));
    expect(seeDraw).toBeDefined();
    // Card interior width is ~161px; text right edge must not exceed card x + 161 - 6
    const cardRightBound = seeDraw!.x + 152;
    expect(seeDraw!.x + seeDraw!.width).toBeLessThanOrEqual(cardRightBound);
    expect(rects.length).toBeGreaterThan(0);
  });

  it('Table left-aligned columns never collide with adjacent column text', () => {
    const renderer = new OpenUICanvasRenderer({ theme: 'rpg16' });
    renderer.setSource(
      [
        'root = Stack([card], 8)',
        'card = Card([tbl], hdr)',
        'hdr = CardHeader("GOBLIN SHOP", "Wares", "145g")',
        'tbl = Table(cols, rows, "WARES ON THE COUNTER")',
        'cols = [{key: "item", label: "Item"}, {key: "perk", label: "Unlocks"}, {key: "cost", label: "Cost", align: "right"}]',
        'rows = [{item: "Firebrand Blade", perk: "Fire Slash (650+ dmg)", cost: "90g"}, {item: "Healing Elixir", perk: "Restore 40 HP", cost: "35g"}]',
      ].join('\n'),
      true,
    );

    const { ctx, texts } = createBitmapMetricsCtx();
    renderer.render(ctx, { x: 8, y: 10, w: 374, h: 620 }, 1000);

    const itemDraw = texts.find((t) => t.text.startsWith('Firebrand'));
    const perkDraw = texts.find((t) => t.text.startsWith('Fire Slash'));
    expect(itemDraw).toBeDefined();
    expect(perkDraw).toBeDefined();
    expect(itemDraw!.x + itemDraw!.width).toBeLessThanOrEqual(perkDraw!.x - 2);
  });

  it('Ghost button never renders transparent over yellow borderInner', () => {
    const renderer = new OpenUICanvasRenderer({ theme: 'rpg16' });
    renderer.setSource(
      [
        'root = Stack([btn], 8)',
        'btn = Button("BACK TO DUNGEON", @GameAction("leave", "merchant", "none"), "ghost")',
      ].join('\n'),
      true,
    );

    const { ctx, rects } = createBitmapMetricsCtx();
    renderer.render(ctx, { x: 8, y: 10, w: 374, h: 200 }, 1000);

    const transparentRects = rects.filter((r) => r.fillStyle === 'transparent');
    expect(transparentRects).toHaveLength(0);

    // Must paint a dark interior rect inside the button border (different from borderInner)
    const box = renderer.getHitBoxes().find((b) => b.kind === 'button');
    expect(box).toBeDefined();
    const interiorFill = rects.find(
      (r) =>
        r.x > box!.rect.x &&
        r.y > box!.rect.y &&
        r.w < box!.rect.w &&
        r.fillStyle !== THEMES.rpg16.borderOuter &&
        r.fillStyle !== THEMES.rpg16.borderInner &&
        r.fillStyle !== THEMES.rpg16.borderHighlight,
    );
    expect(interiorFill).toBeDefined();
  });

  it('Unlock Toast fits strictly inside its box and avoids unsupported ★ glyph', () => {
    const engine = new ArcadeEngine();
    applyGameAction(engine.progress, 'oracle', 'bless', 'oracle', 'flame', undefined, 1000);

    const { ctx, texts, rects } = createBitmapMetricsCtx();
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 390, h: 640 }, 1500);

    // No unsupported ★ glyph in rendered text
    const starText = texts.find((t) => t.text.includes('★'));
    expect(starText).toBeUndefined();

    // Find the bottom-anchored toast background rect so it never covers CardHeader at top
    const toastBg = rects.find(
      (r) => r.fillStyle === THEMES.rpg16.panelBg && r.w >= 280 && r.y >= 480 && r.y + r.h <= 635,
    );
    expect(toastBg).toBeDefined();

    const toastTexts = texts.filter(
      (t) => t.y >= toastBg!.y && t.y <= toastBg!.y + toastBg!.h,
    );
    expect(toastTexts.length).toBeGreaterThanOrEqual(2);
    for (const tt of toastTexts) {
      expect(tt.width).toBeLessThanOrEqual(toastBg!.w - 12);
    }
  });
});
