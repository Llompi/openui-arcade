import { describe, expect, it, vi } from 'vitest';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import type { ActionEvent, OpenUIError } from '../types.ts';

interface TextDrawCall {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  width: number;
  align: CanvasTextAlign;
}

function parseFontPx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? Number(m[1]) : 10;
}

function createInspectingCtx(): {
  ctx: CanvasRenderingContext2D;
  texts: TextDrawCall[];
} {
  const texts: TextDrawCall[] = [];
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
    fillRect: noop,
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    fillText(text: string, x: number, y: number) {
      const fontSize = parseFontPx(ctx.font);
      texts.push({
        text,
        x,
        y,
        fontSize,
        width: text.length * fontSize,
        align: ctx.textAlign,
      });
    },
    measureText(text: string) {
      const fontSize = parseFontPx(ctx.font);
      return { width: text.length * fontSize };
    },
  } as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

function assertAllTextInsideViewport(texts: TextDrawCall[], viewportX: number, viewportW: number): void {
  const leftBound = viewportX + 4;
  const rightBound = viewportX + viewportW - 4;
  for (const t of texts) {
    const left =
      t.align === 'center' ? t.x - t.width / 2 : t.align === 'right' ? t.x - t.width : t.x;
    const right = left + t.width;
    expect(left, `text "${t.text}" spilled left (${left} < ${leftBound})`).toBeGreaterThanOrEqual(leftBound - 1);
    expect(right, `text "${t.text}" spilled right (${right} > ${rightBound})`).toBeLessThanOrEqual(rightBound + 1);
  }
}

const FATE_SAMPLE = [
  'root = Stack([tarot, dice, coins, skulls], 10)',
  'tarot = TarotHand([{id: "sun", numeral: "XIX", name: "THE SUN", subtitle: "Solar Pact", effect: "+30 DMG and Heal 15 HP", tone: "warning", reversed: false, action: @GameAction("tarot_pick", "sun", "upright")}, {id: "moon", numeral: "XVIII", name: "THE MOON", subtitle: "Shadow Cut", effect: "Shatter 500 Boss Shield", curse: "Lose 12 HP", tone: "info", reversed: true, action: @GameAction("tarot_pick", "moon", "reversed")}], "ARCANA DRAW")',
  'dice = DiceTray([{sides: 6, value: 4, locked: false}, {sides: 8, value: 7, locked: true}, {sides: 20, value: 18, locked: false, cursed: true}], 18, "VOID DICE TRAY", @GameAction("dice_roll", "dragon", "void"), "Tap a die to lock; roll to beat 18+")',
  'coins = CoinFlip([{face: "heads", label: "CROWN"}, {face: "edge", label: "GLITCH"}], "BLACK MARKET WAGER", "+90g Jackpot", "-15 HP Mimic Bite", 2, @GameAction("coin_flip", "merchant", "wager"))',
  'skulls = SkullTrack(2, 5, "SKULL CHECKPOINT 2/5", "Reversed Arcana & +1 Extra Die active", @GameAction("skull_push", "skull", "push"), @GameAction("skull_cashout", "skull", "cashout"))',
].join('\n');

describe('Fate & Chance native OpenUI widgets (TarotHand, DiceTray, CoinFlip, SkullTrack)', () => {
  it('parses all four widgets cleanly and contains all rendered text within 340px mobile viewport', () => {
    const errors: OpenUIError[] = [];
    const renderer = new OpenUICanvasRenderer({
      onError: (errs) => errors.push(...errs),
    });
    const res = renderer.setSource(FATE_SAMPLE, true);
    expect(errors).toEqual([]);
    expect(res!.meta.errors ?? []).toEqual([]);
    expect(res!.root).not.toBeNull();

    const viewport = { x: 8, y: 10, w: 340, h: 1200 };
    const { ctx, texts } = createInspectingCtx();
    renderer.render(ctx, viewport, 1000);

    // Ensure non-fallback widget titles/labels actually rendered
    const joined = texts.map((t) => t.text).join('\n');
    expect(joined).toContain('ARCANA DRAW');
    expect(joined).toContain('THE SUN');
    expect(joined).toContain('VOID DICE TRAY');
    expect(joined).toContain('BLACK MARKET WAGER');
    expect(joined).toContain('SKULL CHECKPOINT');

    assertAllTextInsideViewport(texts, viewport.x, viewport.w);
  });

  it('registers interactive hit boxes that emit @GameAction when tapped or clicked', () => {
    const actions: ActionEvent[] = [];
    const renderer = new OpenUICanvasRenderer({
      onAction: (ev) => actions.push(ev),
    });
    renderer.setSource(FATE_SAMPLE, true);

    const viewport = { x: 8, y: 10, w: 340, h: 1200 };
    const { ctx } = createInspectingCtx();
    renderer.render(ctx, viewport, 1000);

    const boxes = renderer.getHitBoxes();
    const tarotBox = boxes.find((b) => b.kind === 'tarot' && b.label.includes('SUN'));
    const diceRollBox = boxes.find((b) => b.kind === 'dice' && b.meta?.role === 'roll');
    const diceLockBox = boxes.find((b) => b.kind === 'dice' && b.meta?.role === 'die');
    const coinBox = boxes.find((b) => b.kind === 'coin');
    const skullPushBox = boxes.find((b) => b.kind === 'skull' && b.meta?.role === 'push');
    const skullCashBox = boxes.find((b) => b.kind === 'skull' && b.meta?.role === 'cashout');

    expect(tarotBox).toBeDefined();
    expect(diceRollBox).toBeDefined();
    expect(diceLockBox).toBeDefined();
    expect(coinBox).toBeDefined();
    expect(skullPushBox).toBeDefined();
    expect(skullCashBox).toBeDefined();

    for (const box of [tarotBox!, diceLockBox!, diceRollBox!, coinBox!, skullPushBox!, skullCashBox!]) {
      renderer.handlePointerDown(box.rect.x + box.rect.w / 2, box.rect.y + box.rect.h / 2);
    }

    const verbs = actions.map((a) => a.params?.verb);
    expect(verbs).toContain('tarot_pick');
    expect(verbs).toContain('dice_toggle_lock');
    expect(verbs).toContain('dice_roll');
    expect(verbs).toContain('coin_flip');
    expect(verbs).toContain('skull_push');
    expect(verbs).toContain('skull_cashout');
  });

  it('safely renders partial/null array elements mid-stream without console.error', () => {
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const renderer = new OpenUICanvasRenderer();
      const partialStream = [
        'root = Stack([tarot, dice, coins], 8)',
        'tarot = TarotHand([null], "ARCANA")',
        'dice = DiceTray([null], 8, "LOCKPICK")',
        'coins = CoinFlip([null], "WAGER")',
      ].join('\n');
      renderer.setSource(partialStream, false);
      const { ctx } = createInspectingCtx();
      renderer.render(ctx, { x: 8, y: 10, w: 340, h: 900 }, 1000);
      expect(errSpy).not.toHaveBeenCalled();
    } finally {
      errSpy.mockRestore();
    }
  });

  it('parses SlotBoard, ChamberRack, 3-card vertical TarotHand, and dice_select within 340px width', () => {
    const actions: ActionEvent[] = [];
    const errors: OpenUIError[] = [];
    const renderer = new OpenUICanvasRenderer({
      onError: (errs) => errors.push(...errs),
      onAction: (ev) => actions.push(ev),
    });

    const sample = [
      'root = Stack([rack, slots, dice, tarot3], 8)',
      'rack = ChamberRack(2, 1, "live", 11, "ENEMY CHAMBER", "Eject live shells with Jam [>=5]")',
      'slots = SlotBoard([{id: "fire", name: "FIREBRAND", rule: "[EVEN]", formula: "2x+4 DMG", highlighted: true, tone: "warning", action: @GameAction("slot_use", "fire", "0")}, {id: "buckler", name: "BUCKLER", rule: "[<=3]", formula: "2x+5 SHD", used: true, tone: "info"}, {id: "coin", name: "COIN AMP", rule: "[ANY]", formula: "2x NEXT DIE", highlighted: true, tone: "accent", action: @GameAction("slot_use", "coin", "0")}, {id: "jam", name: "JAM SHELL", rule: "[>=5]", formula: "EJECT LIVE", locked: false, tone: "danger"}], "EQUIPMENT SLOTS", "DIE: d6=4")',
      'dice = DiceTray([{sides: 6, value: 4, used: false}, {sides: 6, value: 2, used: false}, {sides: 10, value: 9, used: true, cursed: true}], 10, "ROLLED POOL", null, "Tap a die to select", 0)',
      'tarot3 = TarotHand([{id: "c1", numeral: "I", name: "SOLAR EMBER", effect: "Peek shells +2 Fire DMG", tone: "warning", action: @GameAction("opener_pick", "solar_ember", "upright")}, {id: "c2", numeral: "II", name: "IRON BUCKLER", effect: "Buckler [<=4] +8 Max HP", tone: "info", action: @GameAction("opener_pick", "iron_buckler", "upright")}, {id: "c3", numeral: "III", name: "LOADED PIP", effect: "First die +2 every turn", curse: "Fragile Shield", reversed: true, tone: "danger", action: @GameAction("opener_pick", "loaded_pip", "reversed")}], "CHOOSE OPENING PACT")',
    ].join('\n');

    const res = renderer.setSource(sample, true);
    expect(errors).toEqual([]);
    expect(res!.root).not.toBeNull();

    const viewport = { x: 8, y: 10, w: 340, h: 1200 };
    const { ctx, texts } = createInspectingCtx();
    renderer.render(ctx, viewport, 1000);

    assertAllTextInsideViewport(texts, viewport.x, viewport.w);

    const boxes = renderer.getHitBoxes();
    const slotBox = boxes.find((b) => b.kind === 'slot');
    const dieBox = boxes.find((b) => b.kind === 'dice' && b.meta?.role === 'die' && b.meta?.index === 1);
    expect(slotBox).toBeDefined();
    expect(dieBox).toBeDefined();

    renderer.handlePointerDown(slotBox!.rect.x + 8, slotBox!.rect.y + 8);
    renderer.handlePointerDown(dieBox!.rect.x + 8, dieBox!.rect.y + 8);
    const verbs = actions.map((a) => a.params?.verb);
    expect(verbs).toContain('slot_use');
    expect(verbs).toContain('dice_select');
  });
});
