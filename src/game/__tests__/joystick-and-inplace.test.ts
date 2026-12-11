import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OpenUICanvasRenderer } from '../../renderer/canvasRenderer.ts';
import { ArcadeEngine } from '../engine.ts';
import { computeJoystickVector } from '../joystick.ts';
import { buildDynamicScene } from '../replays.ts';

function createMockCtx(): CanvasRenderingContext2D {
  const noop = vi.fn();
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '10px monospace',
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
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
  } as unknown as CanvasRenderingContext2D;
}

describe('analog virtual joystick math', () => {
  it('returns zero inside deadzone, smooth diagonal ratios mid-drag, and clamps past maxRadius', () => {
    const inside = computeJoystickVector(3, 2, 40, 0.15);
    expect(inside).toEqual({ dx: 0, dy: 0, knobX: 0, knobY: 0, active: false });

    const diagHalf = computeJoystickVector(14.142, 14.142, 40, 0.12);
    expect(diagHalf.active).toBe(true);
    expect(diagHalf.dx).toBeCloseTo(14.142 / 40, 2);
    expect(diagHalf.dy).toBeCloseTo(14.142 / 40, 2);
    expect(diagHalf.knobX).toBeCloseTo(14.142, 2);

    const clamped = computeJoystickVector(100, 0, 40, 0.12);
    expect(clamped.active).toBe(true);
    expect(clamped.dx).toBeCloseTo(1, 5);
    expect(clamped.dy).toBeCloseTo(0, 5);
    expect(clamped.knobX).toBeCloseTo(40, 5);
    expect(clamped.knobY).toBeCloseTo(0, 5);
  });
});

describe('in-place canvas updates without wipes or scroll loss', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
      setTimeout: vi.fn(() => 1),
      clearTimeout: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('OpenUICanvasRenderer.updateSourceInPlace updates AST immediately while preserving scrollOffset', () => {
    const renderer = new OpenUICanvasRenderer();
    const tallA = [
      'root = Stack([c1, c2, c3, c4], 12)',
      'c1 = Callout("TOP", "First block", "info")',
      'c2 = Callout("MID", "Second block", "info")',
      'c3 = Callout("LOW", "Third block", "warning")',
      'c4 = Callout("END", "Bottom block", "accent")',
    ].join('\n');
    const tallB = [
      'root = Stack([c1, c2, c3, c4], 12)',
      'c1 = Callout("TOP", "Updated block", "success")',
      'c2 = Callout("MID", "Second block", "info")',
      'c3 = Callout("LOW", "Third block", "warning")',
      'c4 = Callout("END", "Bottom block", "accent")',
    ].join('\n');

    renderer.setSource(tallA, true);
    const { ctx } = { ctx: createMockCtx() };
    renderer.render(ctx, { x: 8, y: 10, w: 340, h: 200 }, 1000);
    renderer.scrollBy(120);
    expect(renderer.inputState.scrollOffset).toBeGreaterThan(0);
    const savedScroll = renderer.inputState.scrollOffset;

    renderer.updateSourceInPlace(tallB);
    expect(renderer.getParseResult()?.root).not.toBeNull();
    expect(renderer.inputState.scrollOffset).toBe(savedScroll);
  });

  it('ArcadeEngine updates merchant actions in place without wiping root or scroll position', async () => {
    const streamEvents: Array<{ isStreaming: boolean; hasRoot: boolean }> = [];
    const engine = new ArcadeEngine({
      onStreamUpdate: (_code, isStreaming, parseResult) => {
        streamEvents.push({ isStreaming, hasRoot: Boolean(parseResult?.root) });
      },
    });
    const ctx = createMockCtx();

    await engine.enterEncounter('merchant');
    expect(engine.getActiveEncounter()).toBe('merchant');

    // Render complete merchant scene and scroll down inside the modal
    const scene = buildDynamicScene(engine.progress, 'merchant', 'Open shop', {
      model: 'typesafe-jev-system-1',
      latencyMs: 32,
      mode: 'replay',
      summary: 'test',
      answers: {},
    });
    const tallOverlay = { x: 8, y: 10, w: 374, h: 240 };
    engine.streamStaticOpenUI(scene.openui, true);
    engine.renderer.render(ctx, tallOverlay, 1000);
    engine.renderer.scrollBy(150);
    const scrollBefore = engine.renderer.inputState.scrollOffset;
    expect(scrollBefore).toBeGreaterThan(0);

    streamEvents.length = 0;

    // Tapping the same already-active encounter nav is a no-op (no wipe/stream)
    await engine.enterEncounter('merchant');
    expect(streamEvents.some((e) => e.isStreaming)).toBe(false);

    // Triggering dice_toggle_lock via renderer hitbox must update in place cleanly
    const dieBox = engine.renderer.getHitBoxes().find((b) => b.kind === 'dice' && b.meta?.role === 'die');
    expect(dieBox).toBeDefined();
    engine.renderer.handlePointerDown(dieBox!.rect.x + 4, dieBox!.rect.y + 4);

    expect(engine.renderer.getParseResult()?.root).not.toBeNull();
    expect(engine.renderer.inputState.scrollOffset).toBe(scrollBefore);
    expect(streamEvents.some((e) => e.isStreaming)).toBe(false);

    // Triggering dice_roll updates state in place too (no loading wipe)
    engine.renderer.render(ctx, tallOverlay, 1100);
    const rollBox = engine.renderer.getHitBoxes().find((b) => b.kind === 'dice' && b.meta?.role === 'roll');
    expect(rollBox).toBeDefined();
    engine.renderer.handlePointerDown(rollBox!.rect.x + 4, rollBox!.rect.y + 4);

    expect(engine.renderer.getParseResult()?.root).not.toBeNull();
    expect(engine.renderer.inputState.scrollOffset).toBe(scrollBefore);
    expect(streamEvents.some((e) => e.isStreaming)).toBe(false);
  });
});
