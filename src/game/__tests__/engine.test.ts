import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ArcadeEngine } from '../engine.ts';

function createMockCtx(): CanvasRenderingContext2D {
  const noop = vi.fn();
  return {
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
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    measureText: vi.fn((text: string) => ({ width: text.length * 6 })),
  } as unknown as CanvasRenderingContext2D;
}

describe('ArcadeEngine mobile & touch behaviors', () => {
  beforeEach(() => {
    vi.stubGlobal('window', {
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('computes compact overlay viewport on narrow mobile screens and centered on desktop', () => {
    const engine = new ArcadeEngine();
    const mobile = engine.getOverlayViewport({ x: 0, y: 0, w: 390, h: 640 });
    expect(mobile).toEqual({ x: 8, y: 10, w: 374, h: 620 });

    const desktop = engine.getOverlayViewport({ x: 0, y: 0, w: 1200, h: 800 });
    expect(desktop.w).toBe(760);
    expect(desktop.x).toBe(220);
  });

  it('supports tap-to-walk toward floor coordinates and instant tap on NPC', () => {
    const engine = new ArcadeEngine();
    const ctx = createMockCtx();
    const startX = engine.arena.px;
    const startY = engine.arena.py;

    // Tap empty floor to the right & slightly up (away from all NPCs)
    engine.handleCanvasPointerDown(210, 175, { x: 0, y: 0, w: 320, h: 240 });
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 320, h: 240 }, 100);
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 320, h: 240 }, 150);

    expect(engine.arena.px).toBeGreaterThan(startX);
    expect(engine.arena.py).toBeLessThan(startY);

    // Tap directly on the Goblin Merchant sprite (world x=66, y=150)
    engine.handleCanvasPointerDown(66, 144, { x: 0, y: 0, w: 320, h: 240 });
    expect(engine.getActiveEncounter()).toBe('merchant');
  });

  it('supports virtual D-Pad direction and engageNearby()', () => {
    const nearbyEvents: Array<string | null> = [];
    const engine = new ArcadeEngine({
      onNearbyChange: (n) => nearbyEvents.push(n),
    });
    engine.setTouchMode(true);
    const ctx = createMockCtx();

    const initialX = engine.arena.px;
    engine.setVirtualDirection(-1, 0);
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 320, h: 240 }, 100);
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 320, h: 240 }, 150);
    expect(engine.arena.px).toBeLessThan(initialX);
    engine.setVirtualDirection(0, 0);

    // Move hero next to Goblin Merchant and verify engageNearby
    engine.arena.px = 66;
    engine.arena.py = 155;
    engine.tickAndRender(ctx, { x: 0, y: 0, w: 320, h: 240 }, 200);
    expect(engine.getNearbyEncounter()).toBe('merchant');
    expect(nearbyEvents.at(-1)).toBe('merchant');

    expect(engine.engageNearby()).toBe(true);
    expect(engine.getActiveEncounter()).toBe('merchant');
  });

  it('streams initial SILICON GAMBIT opener on first boot, then updates in place on new_run', async () => {
    const callbacks: Array<() => void> = [];
    vi.stubGlobal('window', {
      setInterval: vi.fn((fn: () => void) => {
        callbacks.push(fn);
        return callbacks.length;
      }),
      clearInterval: vi.fn(),
    });

    const streamEvents: Array<{ isStreaming: boolean; hasRoot: boolean }> = [];
    const engine = new ArcadeEngine({
      onStreamUpdate: (_code, isStreaming, parseResult) => {
        streamEvents.push({ isStreaming, hasRoot: Boolean(parseResult?.root) });
      },
    });

    await engine.enterEncounter('run');
    expect(streamEvents[0]?.isStreaming).toBe(true);
    expect(callbacks.length).toBe(1);

    let guard = 0;
    while (streamEvents.at(-1)?.isStreaming && guard < 100) {
      callbacks[0]();
      guard += 1;
    }
    expect(streamEvents.at(-1)?.isStreaming).toBe(false);
    expect(streamEvents.at(-1)?.hasRoot).toBe(true);

    streamEvents.length = 0;
    const intervalsBeforeNewRun = callbacks.length;
    await engine.enterEncounter('run', 'new_run');
    expect(callbacks.length).toBe(intervalsBeforeNewRun);
    expect(streamEvents.some((e) => e.isStreaming)).toBe(false);
    expect(streamEvents.at(-1)?.hasRoot).toBe(true);
  });
});
