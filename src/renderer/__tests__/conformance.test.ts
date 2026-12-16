// OpenUI's official 1.0 conformance suite, level 1 (program), run through OpenUICanvasRenderer.
// Every program goes in through the renderer's own entry points (appendChunk for streaming cases,
// setSource otherwise), and the result is read back from the renderer: the evaluated tree it draws,
// the errors it reports to the host, and its parse result. The comparison rules follow the suite's
// README and lang-core's reference runner (packages/lang-core/src/__tests__/conformance.test.ts,
// MIT, Thesys Inc.). Each case is also drawn at phone and desktop width.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import {
  evaluate,
  jsonToOpenUI,
  mergeStatements,
  parseStructuredRules,
  validate,
  type ElementNode,
  type OpenUIError,
} from '@openuidev/lang-core';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { FIXTURE_CASES, FIXTURE_SCHEMA, fixtureLibrary } from './conformance/fixtures.ts';
import { createRecordingCanvas } from './conformance/recordingCanvas.ts';

type Dict = Record<string, unknown>;
type Evaluate = (ast: unknown) => unknown;

const json = <T>(v: T): T => (v === undefined ? v : JSON.parse(JSON.stringify(v)));
const same = (a: unknown, b: unknown) => isDeepStrictEqual(json(a), json(b));

const actionParamKeys = Object.fromEntries(
  Object.entries(FIXTURE_SCHEMA.actions ?? {}).map(([name, a]) => [
    name,
    Object.keys(a.params.properties ?? {}),
  ]),
);

// ─── Summary (fixtures README, "How the tree is summarized") ───

function summarizeAction(step: Dict, ev: Evaluate): Dict {
  switch (step.type) {
    case 'continue_conversation':
      return {
        action: 'ToAssistant',
        args: step.context == null ? [step.message] : [step.message, step.context],
      };
    case 'open_url':
      return { action: 'OpenUrl', args: [step.url] };
    case 'set':
      return { action: 'Set', args: [step.target, ev(step.valueAST) ?? null] };
    case 'reset':
      return { action: 'Reset', args: step.targets };
    case 'run':
      return { action: 'Run', args: [step.statementId] };
    default: {
      const params = (step.params as Dict) ?? {};
      const keys = actionParamKeys[step.name as string] ?? Object.keys(params);
      return { action: step.name, args: keys.map((k) => summarize(params[k], ev)) };
    }
  }
}

function summarize(v: unknown, ev: Evaluate): unknown {
  if (v == null || typeof v !== 'object') return v ?? null;
  if (Array.isArray(v)) return v.map((x) => summarize(x, ev));
  const o = v as Dict;
  if (o.type === 'element') {
    const props = Object.entries(o.props as Dict)
      .map(([k, pv]) => [k, summarize(pv, ev)])
      .filter(([, s]) => s !== null);
    return { type: o.typeName, props: Object.fromEntries(props) };
  }
  if (Array.isArray(o.steps)) return { actions: (o.steps as Dict[]).map((s) => summarizeAction(s, ev)) };
  if (o.__reactive === 'assign') return { $binding: o.target };
  return Object.fromEntries(Object.entries(o).map(([k, pv]) => [k, summarize(pv, ev)]));
}

// ─── Comparison (fixtures README, "Comparison") ───

/** Each expected entry claims one actual entry that agrees on the keys it lists. */
function claims(expected: Dict[], actual: object[]): boolean {
  const pool = [...actual] as Dict[];
  return [...expected]
    .sort((a, b) => Object.keys(b).length - Object.keys(a).length)
    .every((e) => {
      const i = pool.findIndex((a) => Object.entries(e).every(([k, v]) => same(v, a[k] ?? null)));
      return i !== -1 && pool.splice(i, 1).length === 1;
    });
}

const asSet = (xs: unknown) => (Array.isArray(xs) ? [...new Set(xs)].sort() : xs);
const COMPARE: Record<string, (want: unknown, got: unknown) => boolean> = {
  root: same,
  errors: (w, g) => (w as Dict[]).length === (g as Dict[]).length && claims(w as Dict[], g as Dict[]),
  unresolved: (w, g) => same(asSet(w), asSet(g)),
  orphans: (w, g) => same(asSet(w), asSet(g)),
  incomplete: same,
  state: same,
  statements: same,
  errorObjects: (w, g) => claims(w as Dict[], g as Dict[]),
};
const OPTIONAL = ['state', 'statements', 'errorObjects'];

// ─── Running a program through the renderer ───

interface Mounted {
  renderer: OpenUICanvasRenderer;
  hostErrors: () => OpenUIError[];
}

function mount(): Mounted {
  let hostErrors: OpenUIError[] = [];
  const renderer = new OpenUICanvasRenderer({
    library: fixtureLibrary,
    crt: false,
    onError: (errors) => {
      hostErrors = errors;
    },
  });
  return { renderer, hostErrors: () => hostErrors };
}

/** What the renderer holds once the stream has ended, in the suite's canonical form. */
function canonical({ renderer, hostErrors }: Mounted) {
  const result = renderer.getParseResult();
  const view = renderer.getView();
  if (!result || !view) throw new Error('the renderer holds no program');
  const tree = renderer.getEvaluatedRoot();
  const errorObjects = hostErrors();
  return {
    tree,
    root: summarize(tree, (ast) => evaluate(ast as never, view.evaluationContext)),
    errors: errorObjects.map(({ code, statementId }) => ({ code, statementId })),
    errorObjects,
    unresolved: result.meta.unresolved,
    orphans: result.meta.orphaned,
    incomplete: result.meta.incomplete,
    state: json(result.stateDeclarations ?? {}),
  };
}

/** Draws the program at phone and desktop width; a component that fails to draw fails the case. */
function drawErrors(renderer: OpenUICanvasRenderer): string[] {
  const failures: string[] = [];
  const originalError = console.error;
  console.error = (...args: unknown[]) => failures.push(args.map(String).join(' '));
  try {
    for (const [w, h] of [
      [390, 844],
      [1280, 800],
    ]) {
      renderer.render(createRecordingCanvas().ctx, { x: 0, y: 0, w, h }, 0);
    }
  } finally {
    console.error = originalError;
  }
  return failures.map((f) => `draw: ${f}`);
}

function check(id: string, expected: Dict, mounted: Mounted, statements?: string[]): string[] {
  const actual: Dict = { ...canonical(mounted), statements };
  const diffs = Object.entries(COMPARE)
    .filter(([k, ok]) => (k in expected || !OPTIONAL.includes(k)) && !ok(expected[k], actual[k]))
    .map(([k]) => `${k}: expected ${JSON.stringify(expected[k])}, got ${JSON.stringify(actual[k])}`);

  if (id.includes('-roundtrip-') && actual.tree) {
    const again = mount();
    again.renderer.setSource(jsonToOpenUI(actual.tree as ElementNode, fixtureLibrary), true);
    const root = canonical(again).root;
    if (!same(root, expected.root)) diffs.push(`roundtrip: parses to ${JSON.stringify(root)}`);
    again.renderer.dispose();
  }
  diffs.push(...drawErrors(mounted.renderer));
  mounted.renderer.dispose();
  return diffs;
}

function runProgram(id: string, files: Record<string, string>): string[] {
  const expected = JSON.parse(files['expected.json']) as Dict;

  if (files['chunks.json']) {
    const chunks = JSON.parse(files['chunks.json']) as string[];
    const streamed = mount();
    chunks.forEach((chunk, i) => streamed.renderer.appendChunk(chunk, i === chunks.length - 1));
    const batch = mount();
    batch.renderer.setSource(chunks.join(''), true);
    return [
      ...check(id, expected, streamed).map((d) => `streamed ${d}`),
      ...check(id, expected, batch).map((d) => `batch ${d}`),
    ];
  }

  const program = mount();
  const patch = files['patch.oui'];
  if (patch === undefined) {
    program.renderer.setSource(files['input.oui'], true);
    return check(id, expected, program);
  }
  // An edit: the host merges the patch into the program it holds and renders the result.
  const merged = mergeStatements(files['input.oui'], patch);
  program.renderer.setSource(files['input.oui'], true);
  program.renderer.updateSourceInPlace(merged);
  const statements = merged.split('\n').flatMap((l) => /^(\$?\w+)\s*=(?!=)/.exec(l)?.[1] ?? []);
  return check(id, expected, program, statements);
}

// Validation cases check lang-core's rule validator directly: they have no program to render.
function runValidation(files: Record<string, string>): string[] {
  const { cases } = JSON.parse(files['validation.json']) as {
    cases: { rules: unknown; value: unknown; valid: boolean }[];
  };
  return cases.flatMap(({ rules, value, valid }, i) => {
    const error = validate(value, parseStructuredRules(rules));
    if ((error === undefined) === valid) return [];
    return [`case ${i} ${JSON.stringify(rules)} ${JSON.stringify(value)}: got ${JSON.stringify(error)}`];
  });
}

describe('OpenUI 1.0 conformance, level 1, through OpenUICanvasRenderer', () => {
  it('finds all 59 cases', () => {
    expect(FIXTURE_CASES).toHaveLength(59);
  });

  for (const { id, files } of FIXTURE_CASES) {
    it(id, () => {
      const diffs = files['validation.json'] ? runValidation(files) : runProgram(id, files);
      if (diffs.length) expect.fail(`${id}\n  ${diffs.join('\n  ')}`);
    });
  }
});
