import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArcadeAudio } from '../audio.ts';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { THEMES } from '../themes.ts';
import { createDungeonArena, drawDungeonArena, WALL_THICKNESS, WORLD_W } from '../../game/tilemap.ts';

function createMockCtx(): {
  ctx: CanvasRenderingContext2D;
  fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }>;
  texts: Array<{ text: string; x: number; y: number; fillStyle: string }>;
} {
  const fillRects: Array<{ x: number; y: number; w: number; h: number; fillStyle: string }> = [];
  const texts: Array<{ text: string; x: number; y: number; fillStyle: string }> = [];
  const noop = vi.fn();
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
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
      fillRects.push({ x, y, w, h, fillStyle: String(ctx.fillStyle) });
    },
    fillText(text: string, x: number, y: number) {
      texts.push({ text, x, y, fillStyle: String(ctx.fillStyle) });
    },
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, fillRects, texts };
}

describe('Mobile touch & tilemap compatibility', () => {
  afterEach(() => {
    delete (globalThis as { AudioContext?: unknown }).AudioContext;
  });

  it('supports 1:1 touch scrollBy with clamping', () => {
    const renderer = new OpenUICanvasRenderer();
    const lines = ['root = Stack([c1, c2, c3, c4], 10)'];
    for (let i = 1; i <= 4; i++) {
      lines.push(`c${i} = Card([t${i}], null)`);
      lines.push(`t${i} = TextContent("Line ${i} long text block for scroll height testing", "body")`);
    }
    renderer.setSource(lines.join('\n'), true);
    const { ctx } = createMockCtx();
    renderer.render(ctx, { x: 0, y: 0, w: 340, h: 160 }, 1000);

    expect(renderer.inputState.maxScroll).toBeGreaterThan(0);
    expect(renderer.scrollBy(40)).toBe(true);
    expect(renderer.inputState.scrollOffset).toBe(40);
    expect(renderer.scrollBy(-200)).toBe(true);
    expect(renderer.inputState.scrollOffset).toBe(0);
    expect(renderer.scrollBy(99999)).toBe(true);
    expect(renderer.inputState.scrollOffset).toBe(renderer.inputState.maxScroll);
  });

  it('supports smooth slider drag across left, center, and right', () => {
    const renderer = new OpenUICanvasRenderer();
    renderer.setSource(
      ['root = Stack([s], 8)', 's = Slider("bid", "Offer", 10, 50, 5, 20)'].join('\n'),
      true,
    );
    const { ctx } = createMockCtx();
    renderer.render(ctx, { x: 0, y: 0, w: 360, h: 240 }, 1000);
    const sliderBox = renderer.getHitBoxes().find((b) => b.kind === 'slider');
    expect(sliderBox).toBeDefined();

    expect(renderer.beginSliderDrag(sliderBox!.rect.x, sliderBox!.rect.y + 4)).toBe(true);
    expect((renderer.getFormValues().sliders as Record<string, number>).bid).toBe(10);

    expect(renderer.updateSliderDrag(sliderBox!.rect.x + sliderBox!.rect.w / 2)).toBe(true);
    expect((renderer.getFormValues().sliders as Record<string, number>).bid).toBe(30);

    expect(renderer.updateSliderDrag(sliderBox!.rect.x + sliderBox!.rect.w)).toBe(true);
    expect((renderer.getFormValues().sliders as Record<string, number>).bid).toBe(50);

    renderer.endSliderDrag();
    expect(renderer.updateSliderDrag(sliderBox!.rect.x)).toBe(false);
  });

  it('bridges Canvas Input focus/value changes for mobile virtual keyboards', () => {
    const activeEvents: Array<{ name: string; value: string } | null> = [];
    const renderer = new OpenUICanvasRenderer({
      onActiveInputChange: (active) => activeEvents.push(active ? { name: active.name, value: active.value } : null),
    });
    renderer.setSource(
      ['root = Stack([inp], 8)', 'inp = Input("note", "Note", "type", "hi")'].join('\n'),
      true,
    );
    const { ctx } = createMockCtx();
    renderer.render(ctx, { x: 0, y: 0, w: 360, h: 240 }, 1000);
    const inpBox = renderer.getHitBoxes().find((b) => b.kind === 'input');
    expect(inpBox).toBeDefined();

    renderer.handlePointerDown(inpBox!.rect.x + 8, inpBox!.rect.y + 8);
    expect(renderer.getActiveInputMeta()).toMatchObject({ name: 'note', value: 'hi' });
    expect(activeEvents.at(-1)).toEqual({ name: 'note', value: 'hi' });

    renderer.setInputValue('note', 'hello mobile');
    expect((renderer.getFormValues().inputs as Record<string, string>).note).toBe('hello mobile');

    renderer.blurActiveInput();
    expect(renderer.getActiveInputMeta()).toBeNull();
    expect(activeEvents.at(-1)).toBeNull();
  });

  it('unlocks Web Audio safely with or without AudioContext', () => {
    const audioNoCtx = new ArcadeAudio();
    expect(() => audioNoCtx.unlock()).not.toThrow();

    const resume = vi.fn().mockResolvedValue(undefined);
    class MockAudioContext {
      state = 'suspended';
      resume = resume;
      suspend = vi.fn().mockResolvedValue(undefined);
      close = vi.fn().mockResolvedValue(undefined);
    }
    (globalThis as { AudioContext?: unknown }).AudioContext = MockAudioContext;

    const audioWithCtx = new ArcadeAudio();
    audioWithCtx.unlock();
    expect(resume).toHaveBeenCalledTimes(1);
    audioWithCtx.dispose();
  });

  it('clamps TAP TO ENGAGE badge inside dungeon walls with crisp NES contrast', () => {
    const arena = createDungeonArena();
    arena.px = 66;
    arena.py = 152;
    const { ctx, fillRects, texts } = createMockCtx();
    drawDungeonArena(ctx, { x: 0, y: 0, w: 320, h: 240 }, arena, THEMES.nes, 1000, true);

    const badgeText = texts.find((t) => t.text === 'TAP TO ENGAGE');
    expect(badgeText).toBeDefined();
    expect(badgeText!.fillStyle).toBe(THEMES.nes.accent);

    // Ensure badge fillRect stays inside [WALL_THICKNESS, WORLD_W - WALL_THICKNESS]
    const badgeInner = fillRects.find((r) => r.fillStyle === THEMES.nes.panelBg && r.w >= 80);
    expect(badgeInner).toBeDefined();
    expect(badgeInner!.x).toBeGreaterThanOrEqual(WALL_THICKNESS);
    expect(badgeInner!.x + badgeInner!.w).toBeLessThanOrEqual(WORLD_W - WALL_THICKNESS);
  });
});
