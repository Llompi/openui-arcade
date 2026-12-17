// The standard dialect: programs written for OpenUI's React standard library draw on the canvas.
// examples/standard-showcase.oui uses every one of the 82 components; this suite checks that each
// one evaluates, draws without the "[Name]" fallback, survives streaming, and that clicks on the
// drawn form controls store the same values, in the same shape, as @openuidev/react-ui.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ActionEvent } from '@openuidev/lang-core';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { standardLibrarySpec, TRANSLATED_COMPONENTS } from '../standard/index.ts';
import type { HitBox } from '../types.ts';
import { createRecordingCanvas } from './conformance/recordingCanvas.ts';

const SHOWCASE = readFileSync(new URL('../../../examples/standard-showcase.oui', import.meta.url), 'utf8');
const VIEWPORTS = [
  { x: 0, y: 0, w: 390, h: 844 },
  { x: 0, y: 0, w: 1280, h: 800 },
];
const TALL = { x: 0, y: 0, w: 1280, h: 6000 };

function mountShowcase() {
  const errors: string[] = [];
  const actions: ActionEvent[] = [];
  const renderer = new OpenUICanvasRenderer({
    dialect: 'standard',
    onError: (found) => errors.push(...found.map((e) => `${e.code} ${e.statementId ?? ''} ${e.message}`)),
    onAction: (event) => actions.push(event),
  });
  return { renderer, errors, actions };
}

/** Draws at the given viewport and returns every string the canvas was asked to fill, plus console errors. */
function drawTexts(renderer: OpenUICanvasRenderer, viewport = TALL) {
  const consoleErrors: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => consoleErrors.push(args.map(String).join(' '));
  try {
    const canvas = createRecordingCanvas();
    renderer.render(canvas.ctx, viewport, 0);
    return { texts: canvas.texts, consoleErrors };
  } finally {
    console.error = originalError;
  }
}

function elementTypes(value: unknown, found = new Set<string>()): Set<string> {
  if (Array.isArray(value)) value.forEach((v) => elementTypes(v, found));
  else if (value && typeof value === 'object') {
    const record = value as { type?: unknown; typeName?: unknown; props?: unknown };
    if (record.type === 'element' && typeof record.typeName === 'string') found.add(record.typeName);
    elementTypes(record.type === 'element' ? record.props : Object.values(record), found);
  }
  return found;
}

const press = (renderer: OpenUICanvasRenderer, box: HitBox | undefined, across = 0.5) => {
  if (!box) throw new Error('no such control is drawn');
  renderer.handlePointerDown(box.rect.x + box.rect.w * across, box.rect.y + box.rect.h / 2);
  renderer.render(createRecordingCanvas().ctx, TALL, 0);
};

describe('standard dialect', () => {
  const specNames = Object.keys(standardLibrarySpec.components);

  it('vendors all 82 standard components and translates each one', () => {
    expect(specNames).toHaveLength(82);
    // Containers like TabItem or Series are read by their parent, so they have no translator.
    const consumedByParent = specNames.filter((name) => !TRANSLATED_COMPONENTS.includes(name));
    for (const name of TRANSLATED_COMPONENTS) expect(specNames).toContain(name);
    expect(consumedByParent.length + TRANSLATED_COMPONENTS.length).toBe(82);
  });

  it('evaluates every standard component in the showcase without errors', () => {
    const { renderer, errors } = mountShowcase();
    renderer.setSource(SHOWCASE, true);
    const result = renderer.getParseResult();
    expect(result?.meta.unresolved).toEqual([]);
    expect(result?.meta.orphaned).toEqual([]);
    expect(errors).toEqual([]);
    expect([...elementTypes(renderer.getEvaluatedRoot())].sort()).toEqual([...specNames].sort());
    renderer.dispose();
  });

  it('draws the showcase at phone and desktop size with no fallback boxes', () => {
    const { renderer } = mountShowcase();
    renderer.setSource(SHOWCASE, true);
    for (const viewport of [...VIEWPORTS, TALL]) {
      const { texts, consoleErrors } = drawTexts(renderer, viewport);
      expect(consoleErrors).toEqual([]);
      expect(texts.filter((t) => /^\[[A-Z]\w*\]/.test(t))).toEqual([]);
    }
    renderer.dispose();
  });

  it('draws every prefix of the streamed showcase', () => {
    const { renderer, errors } = mountShowcase();
    for (let end = 1; end <= SHOWCASE.length; end += 7) {
      renderer.setSource(SHOWCASE.slice(0, end), false);
      expect(drawTexts(renderer, VIEWPORTS[0]).consoleErrors).toEqual([]);
    }
    renderer.setSource(SHOWCASE, true);
    expect(drawTexts(renderer, VIEWPORTS[1]).consoleErrors).toEqual([]);
    expect(errors).toEqual([]);
    renderer.dispose();
  });

  it('stores form values in the shape @openuidev/react-ui stores them, and sends them with the action', () => {
    const { renderer, actions } = mountShowcase();
    renderer.setSource(SHOWCASE, true);
    renderer.render(createRecordingCanvas().ctx, TALL, 0);
    const view = renderer.getView();
    if (!view) throw new Error('no program is held');
    const boxes = () => renderer.getHitBoxes();
    const field = (name: string) => view.getFieldValue('signup', name);

    // OptionCards stores its default as soon as it draws, as react-ui's hydrate step does.
    expect(field('mount')).toBe('horse');
    // Multi-select Chips with no default store nothing, as react-ui's getStoredDefaultValue.
    expect(field('style')).toBeUndefined();

    press(renderer, boxes().find((b) => b.meta?.name === 'perks.tough'));
    press(renderer, boxes().find((b) => b.meta?.name === 'sound.music'));
    press(renderer, boxes().filter((b) => b.kind === 'choice' && b.meta?.name === 'style')[1]);
    press(renderer, boxes().filter((b) => b.kind === 'choice' && b.meta?.name === 'path')[1]);
    press(renderer, boxes().filter((b) => b.kind === 'choice' && b.meta?.name === 'mount')[1]);
    press(renderer, boxes().find((b) => b.kind === 'slider'), 0.99);
    press(renderer, boxes().find((b) => b.kind === 'select'));

    expect(field('perks')).toEqual({ lucky: true, tough: true });
    expect(field('sound')).toEqual({ music: false });
    expect(field('style')).toEqual(['sneaky']);
    expect(field('path')).toBe('shadow');
    expect(field('mount')).toBe('wolf');
    expect(field('level')).toEqual([10]);
    expect(field('class')).toBe('knight');

    // Pressing the picked card again clears it, and react-ui's hydrate step then restores the default.
    press(renderer, boxes().filter((b) => b.kind === 'choice' && b.meta?.name === 'mount')[1]);
    expect(field('mount')).toBe('horse');

    press(renderer, boxes().find((b) => b.id.startsWith('btn:formButtons.0')));
    expect(actions).toHaveLength(1);
    expect(actions[0]).toMatchObject({
      type: 'continue_conversation',
      humanFriendlyMessage: 'Start run',
      formName: 'signup',
      formState: {
        signup: {
          perks: { value: { lucky: true, tough: true } },
          style: { value: ['sneaky'], componentType: 'Chips' },
          level: { value: [10] },
          class: { value: 'knight' },
        },
      },
    });
    renderer.dispose();
  });

  describe('findings from review', () => {
    const mount = (source: string, complete = true) => {
      const mounted = mountShowcase();
      mounted.renderer.setSource(source, complete);
      mounted.renderer.render(createRecordingCanvas().ctx, TALL, 0);
      return mounted;
    };
    const texts = (renderer: OpenUICanvasRenderer) => drawTexts(renderer).texts;

    it('shows a Modal only while its open binding is true, and hides a bound Callout once false', () => {
      const closed = mount('root = Stack([m, c])\n$show = false\n$v = false\nm = Modal("Shop", $show, [TextContent("inside")])\nc = Callout("info", "Saved", "x", $v)');
      expect(texts(closed.renderer)).not.toContain('Shop');
      expect(texts(closed.renderer)).not.toContain('Saved');
      const open = mount('root = Stack([m, c])\n$show = true\nm = Modal("Shop", $show, [TextContent("inside")])\nc = Callout("info", "Saved", "x")');
      expect(texts(open.renderer)).toContain('Shop');
      expect(texts(open.renderer)).toContain('Saved');
      const omitted = mount('root = Modal("Shop", null, [TextContent("inside")])');
      expect(texts(omitted.renderer)).not.toContain('Shop');
    });

    it('stores Chips and OptionCards defaults in react-ui\'s shapes', () => {
      const { renderer } = mount(
        'root = Form("f", Buttons([]), [a, b])\na = OptionCards("one", "single", [OptionCard("x", "X"), OptionCard("y", "Y")], null, ["y"])\nb = Chips("many", "multiple", [ChipItem("p", "P"), ChipItem("q", "Q")], null, "q")',
      );
      const view = renderer.getView();
      expect(view?.getFieldValue('f', 'one')).toBe('y');
      expect(view?.getFieldValue('f', 'many')).toEqual(['q']);
    });

    it('keeps slider values on the steps counted from min, inside the range, with no float noise', () => {
      const { renderer } = mount('root = Form("f", Buttons([]), [a, b])\na = Slider("odd", "discrete", -5, 5, 3, [0])\nb = Slider("fine", "continuous", 0, 1, 0.1, [0.2])');
      const view = renderer.getView();
      const [odd, fine] = renderer.getHitBoxes().filter((b) => b.kind === 'slider');
      press(renderer, odd, 1);
      expect(view?.getFieldValue('f', 'odd')).toEqual([4]);
      press(renderer, fine, 0.3);
      expect(view?.getFieldValue('f', 'fine')).toEqual([0.3]);
    });

    it('writes a dragged slider to the form once, on release', () => {
      const { renderer } = mount('root = Form("f", Buttons([]), [Slider("s", "discrete", 0, 10, 1, [0])])');
      const view = renderer.getView();
      const box = renderer.getHitBoxes().find((b) => b.kind === 'slider');
      if (!box) throw new Error('no slider drawn');
      const y = box.rect.y + box.rect.h / 2;
      renderer.beginSliderDrag(box.rect.x, y);
      expect(view?.getFieldValue('f', 's')).toEqual([0]);
      renderer.updateSliderDrag(box.rect.x + box.rect.w * 0.7);
      expect(view?.getFieldValue('f', 's')).toEqual([0]);
      renderer.endSliderDrag();
      expect(view?.getFieldValue('f', 's')).toEqual([7]);
    });

    it('ignores clicks on form controls while the program streams, as react-ui disables them', () => {
      const source = 'root = Form("f", Buttons([]), [CheckBoxGroup("g", [CheckBoxItem("A", "", "a")])])\n';
      const { renderer } = mount(source, false);
      press(renderer, renderer.getHitBoxes().find((b) => b.kind === 'toggle'));
      expect(renderer.getView()?.getFieldValue('f', 'g')).toBeUndefined();
      renderer.setSource(source, true);
      renderer.render(createRecordingCanvas().ctx, TALL, 0);
      press(renderer, renderer.getHitBoxes().find((b) => b.kind === 'toggle'));
      expect(renderer.getView()?.getFieldValue('f', 'g')).toEqual({ a: true });
    });

    it('drops items that have no value yet, and duplicate values, as react-ui does', () => {
      const { renderer } = mount('root = Form("f", Buttons([]), [Select("s", [SelectItem("a", "A"), SelectItem("a", "A again"), SelectItem("", "Blank"), SelectItem("b", "B")])])');
      const select = () => renderer.getHitBoxes().find((b) => b.kind === 'select');
      press(renderer, select());
      press(renderer, select());
      expect(renderer.getView()?.getFieldValue('f', 's')).toBe('b');
    });

    it('fetches an image only once its statement has fully arrived', () => {
      const requested: string[] = [];
      const globals = globalThis as { Image?: unknown };
      const originalImage = globals.Image;
      globals.Image = class {
        complete = false;
        naturalWidth = 0;
        crossOrigin = '';
        set src(url: string) {
          requested.push(url);
        }
      };
      try {
        const source = 'root = Stack([ImageBlock("https://example.com/map.png", "Map")])\n';
        const { renderer } = mountShowcase();
        for (let end = 1; end <= source.length; end++) {
          renderer.setSource(source.slice(0, end), end === source.length);
          renderer.render(createRecordingCanvas().ctx, TALL, 0);
        }
        expect(requested).toEqual(['https://example.com/map.png']);
        renderer.dispose();
      } finally {
        globals.Image = originalImage;
      }
    });

    it('keeps a row picture in place while later statements stream', () => {
      const source =
        'root = Stack([row, after])\n' +
        'row = ImageText("https://example.com/s.png", "Sword", "Iron sword")\n' +
        'after = TextContent("Later statement still streaming in")\n';
      const rowArrived = source.indexOf('\nafter');
      const { renderer } = mountShowcase();
      const titleX: number[] = [];
      for (let end = rowArrived + 1; end <= source.length; end++) {
        renderer.setSource(source.slice(0, end), end === source.length);
        const canvas = createRecordingCanvas();
        const fillText = canvas.ctx.fillText.bind(canvas.ctx);
        canvas.ctx.fillText = (value: string, x: number, y: number) => {
          if (value === 'Iron sword') titleX.push(x);
          fillText(value, x, y);
        };
        renderer.render(canvas.ctx, TALL, 0);
      }
      expect(titleX.length).toBe(source.length - rowArrived);
      expect(new Set(titleX).size).toBe(1);
      renderer.dispose();
    });
  });
});
