import { describe, expect, it, vi } from 'vitest';
import type { ActionEvent } from '@openuidev/lang-core';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { layoutTree } from '../layout.ts';
import { THEMES } from '../themes.ts';
import { REPLAY_SCENES } from '../../game/replays.ts';
import { createRecordingCanvas } from './conformance/recordingCanvas.ts';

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
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    fillText: noop,
    createRadialGradient: vi.fn(() => ({ addColorStop: noop })),
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
  } as unknown as CanvasRenderingContext2D;
}

describe('OpenUICanvasRenderer', () => {
  it('streams chunks progressively and extracts @GameAction params on click', () => {
    const actions: ActionEvent[] = [];
    const renderer = new OpenUICanvasRenderer({
      theme: 'crt',
      onAction: (ev) => actions.push(ev),
    });

    const source = [
      'root = Stack([card, btns], 8)',
      'card = Card([hdr, hp], hdr)',
      'hdr = CardHeader("BOSS", "Phase 1", "LIVE")',
      'hp = ProgressBar("HP", 70, 100, 10, "danger", true)',
      'btns = Buttons([b1, b2], "row")',
      'b1 = Button("STRIKE", @GameAction("strike", "dragon", "fire"), "primary")',
      'b2 = Button("FLEE", @GameAction("flee", "dragon", "none"), "ghost")',
    ].join('\n');

    for (let i = 0; i < source.length; i += 25) {
      const slice = source.slice(i, i + 25);
      const done = i + 25 >= source.length;
      renderer.appendChunk(slice, done);
    }

    const res = renderer.getParseResult();
    expect(res?.root).not.toBeNull();
    expect(res?.meta.errors).toEqual([]);

    const ctx = createMockCtx();
    renderer.render(ctx, { x: 0, y: 0, w: 680, h: 500 }, 1000);
    const boxes = renderer.getHitBoxes();
    const strikeBox = boxes.find((b) => b.kind === 'button' && b.label === 'STRIKE');
    expect(strikeBox).toBeDefined();

    const handled = renderer.handlePointerDown(
      strikeBox!.rect.x + 10,
      strikeBox!.rect.y + 10,
    );
    expect(handled).toBe(true);
    expect(actions).toHaveLength(1);
    expect(actions[0].type).toBe('GameAction');
    expect(actions[0].params.verb).toBe('strike');
    expect(actions[0].params.target).toBe('dragon');
    expect(actions[0].params.payload).toBe('fire');
  });

  it('handles Tabs, Accordion, Toggle, Slider, Select, Input, and ChoiceList statefully', () => {
    const actions: ActionEvent[] = [];
    const renderer = new OpenUICanvasRenderer({ onAction: (ev) => actions.push(ev) });
    const source = [
      'root = Stack([tabs, acc, tgl, sld, sel, inp, ch], 8)',
      'tabs = Tabs([{label: "First", content: t1}, {label: "Second", content: t2}], 0)',
      't1 = TextContent("Tab One", "body")',
      't2 = TextContent("Tab Two", "body")',
      'acc = Accordion([{title: "Lore", content: loreTxt, defaultOpen: false}])',
      'loreTxt = TextContent("Ancient secret", "muted")',
      'tgl = Toggle("ward", "Dragon Ward", false)',
      'sld = Slider("bid", "Offer", 10, 50, 5, 20)',
      'sel = Select("mode", "Weapon", ["Sword", "Axe"], 0)',
      'inp = Input("note", "Note", "type", "hi")',
      'ch = ChoiceList("q", [{label: "Quest A", value: "qa", hint: "500g"}], @GameAction("accept", "quest", "qa"))',
    ].join('\n');

    renderer.setSource(source, true);
    const ctx = createMockCtx();
    renderer.render(ctx, { x: 0, y: 0, w: 640, h: 900 }, 1000);

    const boxes = renderer.getHitBoxes();
    const secondTab = boxes.find((b) => b.kind === 'tab' && b.label === 'Second');
    const accBox = boxes.find((b) => b.kind === 'accordion');
    const toggleBox = boxes.find((b) => b.kind === 'toggle');
    const sliderBox = boxes.find((b) => b.kind === 'slider');
    const selectBox = boxes.find((b) => b.kind === 'select');
    const inputBox = boxes.find((b) => b.kind === 'input');
    const choiceBox = boxes.find((b) => b.kind === 'choice');

    expect(secondTab && accBox && toggleBox && sliderBox && selectBox && inputBox && choiceBox).toBeTruthy();

    renderer.handlePointerDown(secondTab!.rect.x + 5, secondTab!.rect.y + 5);
    renderer.handlePointerDown(accBox!.rect.x + 5, accBox!.rect.y + 5);
    renderer.handlePointerDown(toggleBox!.rect.x + 5, toggleBox!.rect.y + 5);
    renderer.handlePointerDown(sliderBox!.rect.x + sliderBox!.rect.w, sliderBox!.rect.y + 5);
    renderer.handlePointerDown(selectBox!.rect.x + 5, selectBox!.rect.y + 5);
    renderer.handlePointerDown(inputBox!.rect.x + 5, inputBox!.rect.y + 5);
    renderer.handleKeyDown('!');
    renderer.handleKeyDown('Enter');
    renderer.handlePointerDown(choiceBox!.rect.x + 5, choiceBox!.rect.y + 5);

    const form = renderer.getFormValues() as {
      toggles: Record<string, boolean>;
      sliders: Record<string, number>;
      selects: Record<string, number>;
      inputs: Record<string, string>;
      choices: Record<string, number>;
    };
    expect(form.toggles.ward).toBe(true);
    expect(form.sliders.bid).toBe(50);
    expect(form.selects.mode).toBe(1);
    expect(form.inputs.note).toBe('hi!');
    expect(form.choices.q).toBe(0);
    expect(actions[0].params.choiceValue).toBe('qa');

    // Verify keyboard focus cycling works cleanly
    expect(renderer.handleKeyDown('Tab')).toBe(true);
    expect(renderer.handleKeyDown('ArrowUp')).toBe(true);

    // Verify layoutTree computes positive height
    const layout = layoutTree(renderer.getParseResult()!.root, 580, THEMES.rpg16, renderer.inputState, ctx);
    expect(layout.totalHeight).toBeGreaterThan(100);
  });

  it('renders every intermediate streaming chunk of dragon:strike without throwing', () => {
    const renderer = new OpenUICanvasRenderer();
    const ctx = createMockCtx();
    const source = REPLAY_SCENES['dragon:strike'].openui;

    for (let i = 0; i < source.length; i += 18) {
      const slice = source.slice(i, i + 18);
      const done = i + 18 >= source.length;
      renderer.appendChunk(slice, done);
      expect(() => renderer.render(ctx, { x: 8, y: 10, w: 374, h: 620 }, 1000 + i)).not.toThrow();
    }
    expect(renderer.getParseResult()?.meta.errors).toEqual([]);
  });

  it('deduplicates CardHeader when passed both in Card children and Card header prop', () => {
    const renderer = new OpenUICanvasRenderer();
    renderer.setSource(
      [
        'root = Card([hdr, body], hdr)',
        'hdr = CardHeader("ACTION RESOLVED", "Crit Window", "HIT")',
        'body = TextContent("You dealt 642 damage.", "body")',
      ].join('\n'),
      true,
    );
    const ctx = createMockCtx();
    const layout = layoutTree(renderer.getParseResult()!.root, 360, THEMES.rpg16, renderer.inputState, ctx);
    const cardChildren = layout.root?.children ?? [];
    const headerCount = cardChildren.filter((c) => c.element.typeName === 'CardHeader').length;
    expect(headerCount).toBe(1);
  });
});

describe('OpenUICanvasRenderer runs the program, not just its text', () => {
  it('evaluates $state, runs @Set from a canvas click, and redraws the new value', async () => {
    const renderer = new OpenUICanvasRenderer({ crt: false });
    renderer.setSource(
      [
        '$hp = 30',
        'root = Stack([hpText, heal])',
        'hpText = TextContent("HP " + $hp, "body")',
        'heal = Button("HEAL", Action([@Set($hp, $hp + 5)]), "primary")',
      ].join('\n'),
      true,
    );
    const viewport = { x: 0, y: 0, w: 640, h: 480 };
    const before = createRecordingCanvas();
    renderer.render(before.ctx, viewport, 0);
    expect(before.texts).toContain('HP 30');

    const heal = renderer.getHitBoxes().find((b) => b.label === 'HEAL')!;
    renderer.handlePointerDown(heal.rect.x + 4, heal.rect.y + 4);
    await renderer.settled();

    const after = createRecordingCanvas();
    renderer.render(after.ctx, viewport, 0);
    expect(after.texts).toContain('HP 35');
    renderer.dispose();
  });
});
