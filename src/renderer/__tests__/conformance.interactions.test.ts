// OpenUI's official 1.0 conformance suite, level 2 (interaction), played on the canvas.
// Each program is drawn by OpenUICanvasRenderer, and every step is done the way a player does it:
// a click is a pointer press at the centre of the drawn button, and typing is a press on the drawn
// Input followed by key presses. The events the host receives, the final state and the tool calls
// are compared as in lang-core's reference runner
// (packages/lang-core/src/runtime/renderer/__tests__/conformance.interactions.test.ts, MIT, Thesys Inc.).
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { ActionEvent } from '@openuidev/lang-core';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import type { HitBox } from '../types.ts';
import { FIXTURE_CASES, fixtureLibrary } from './conformance/fixtures.ts';
import { createRecordingCanvas } from './conformance/recordingCanvas.ts';

type Dict = Record<string, unknown>;

const json = (v: unknown) => (v === undefined ? null : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => isDeepStrictEqual(json(a), json(b));
const str = JSON.stringify;

// Tall enough that every case's controls are on screen without scrolling.
const VIEWPORT = { x: 0, y: 0, w: 800, h: 3000 };

function draw(renderer: OpenUICanvasRenderer): void {
  renderer.render(createRecordingCanvas().ctx, VIEWPORT, 0);
}

function boxFor(renderer: OpenUICanvasRenderer, statementId: string, kind: HitBox['kind']) {
  return renderer.getHitBoxes().find((b) => b.statementId === statementId && b.kind === kind);
}

function press(renderer: OpenUICanvasRenderer, box: HitBox): void {
  renderer.handlePointerDown(box.rect.x + box.rect.w / 2, box.rect.y + box.rect.h / 2);
}

function typeInto(renderer: OpenUICanvasRenderer, box: HitBox, text: string): void {
  press(renderer, box);
  const current = renderer.getActiveInputMeta();
  if (current?.id !== box.id) throw new Error(`pressing ${box.id} did not focus it`);
  for (let k = 0; k < current.value.length; k++) renderer.handleKeyDown('Backspace');
  for (const char of text) renderer.handleKeyDown(char);
}

async function runInteractions(
  program: string,
  { interactions: steps, expected }: { interactions: Dict[]; expected: Dict },
): Promise<string[]> {
  const events: ActionEvent[] = [];
  const toolCalls: Dict[] = [];
  const tools: Record<string, (args: Dict) => Promise<unknown>> = {};
  const setTool = (name: string, result: unknown) => {
    tools[name] = async (args) => (toolCalls.push({ tool: name, args: json(args) }), json(result));
  };
  // Tool steps before the first user step apply before the program mounts.
  let i = 0;
  for (; i < steps.length && 'tool' in steps[i]; i++) setTool(steps[i].tool as string, steps[i].result);

  const renderer = new OpenUICanvasRenderer({
    library: fixtureLibrary,
    toolProvider: tools,
    crt: false,
    onAction: (e) => events.push(e),
  });
  // As the reference runner: a few macrotask turns, each followed by the re-render it scheduled.
  const settle = async () => {
    for (let k = 0; k < 5; k++) {
      await new Promise((r) => setTimeout(r, 0));
      await renderer.settled();
    }
  };
  const diffs: string[] = [];
  try {
    renderer.setSource(program, true);
    await settle();
    for (; i < steps.length; i++) {
      const step = steps[i];
      if ('tool' in step) {
        setTool(step.tool as string, step.result);
        continue;
      }
      draw(renderer);
      const [id, text] = 'type' in step ? (step.type as [string, string]) : [step.click as string, ''];
      const box = boxFor(renderer, id, 'type' in step ? 'input' : 'button');
      if (!box) {
        diffs.push(`step ${i}: nothing drawn for ${id}`);
        break;
      }
      if ('type' in step) typeInto(renderer, box, text);
      else press(renderer, box);
      await settle();
    }

    // Each expected event is compared on the keys it lists; null means absent or null.
    const want = (expected.events as Dict[]) ?? [];
    const got = events as unknown as Dict[];
    const eventsOk =
      want.length === got.length &&
      want.every((w, k) => Object.entries(w).every(([key, v]) => same(v, got[k][key])));
    if (!eventsOk) diffs.push(`events: expected ${str(want)}, got ${str(json(events))}`);
    const store = renderer.getView()!.store;
    for (const [key, v] of Object.entries((expected.state as Dict) ?? {})) {
      if (!same(v, store.get(key))) diffs.push(`state ${key}: expected ${str(v)}, got ${str(store.get(key))}`);
    }
    // Consecutive identical calls count once.
    const calls = toolCalls.filter((c, k) => k === 0 || !same(c, toolCalls[k - 1]));
    if (expected.toolCalls && !same(expected.toolCalls, calls))
      diffs.push(`toolCalls: expected ${str(expected.toolCalls)}, got ${str(calls)}`);
  } finally {
    renderer.dispose();
  }
  return diffs;
}

const cases = FIXTURE_CASES.filter(({ files }) => files['interactions.json']);

describe('OpenUI 1.0 conformance, level 2, played on the canvas', () => {
  it('finds all 12 interaction cases', () => {
    expect(cases).toHaveLength(12);
  });

  for (const { id, files } of cases) {
    it(`${id}#interactions`, async () => {
      const diffs = await runInteractions(files['input.oui'], JSON.parse(files['interactions.json']));
      if (diffs.length) expect.fail(`${id}\n  ${diffs.join('\n  ')}`);
    });
  }
});
