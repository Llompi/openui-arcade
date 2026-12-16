// Loads OpenUI's official 1.0 conformance suite (conformance/openui-1.0, copied unchanged) and
// builds its test library, the way the reference runners in thesysdev/openui do.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod/v4';
import {
  createLibrary,
  defineAction,
  defineComponent,
  defineFunction,
  markReactive,
  type Library,
  type LibraryJSONSchema,
} from '@openuidev/lang-core';

type Dict = Record<string, unknown>;
type Params = { properties?: Dict };

export const FIXTURES_DIR = path.resolve(
  process.env.OPENUI_FIXTURES ??
    path.join(path.dirname(fileURLToPath(import.meta.url)), '../../../../conformance/openui-1.0'),
);

export const readFixture = (...parts: string[]): string =>
  fs.readFileSync(path.join(FIXTURES_DIR, ...parts), 'utf8');

const subdirs = (...parts: string[]): string[] =>
  fs
    .readdirSync(path.join(FIXTURES_DIR, ...parts), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

/** Every case as `area/name`, with the names of the files in its folder. */
export const FIXTURE_CASES: Array<{ id: string; files: Record<string, string> }> = subdirs().flatMap(
  (area) =>
    subdirs(area).map((name) => {
      const id = `${area}/${name}`;
      const files = Object.fromEntries(
        fs.readdirSync(path.join(FIXTURES_DIR, id)).map((f) => [f, readFixture(id, f)]),
      );
      return { id, files };
    }),
);

const spec = JSON.parse(readFixture('library.json')) as {
  root: string;
  schema: LibraryJSONSchema & {
    $defs: Record<string, Params>;
    actions?: Record<string, { description?: string; params: Params }>;
    functions?: Record<string, { description?: string; params: Params }>;
  };
  components: Record<string, { signature: string; description: string }>;
};

export const FIXTURE_ROOT = spec.root;
export const FIXTURE_SCHEMA = spec.schema;

// The suite leaves function bodies to the runner (fixtures README, "The test library").
const FUNCTION_BODIES: Record<string, (args: Dict) => unknown> = {
  Upper: ({ text }) => String(text ?? '').toUpperCase(),
};

// Only each prop's key matters, with the reactive mark on props whose signature says $binding<.
function propsOf({ properties = {} }: Params, bindable = new Set<string>()) {
  const shape = Object.keys(properties).map((key) => {
    const s = z.any();
    if (bindable.has(key)) markReactive(s);
    return [key, s] as const;
  });
  return z.object(Object.fromEntries(shape));
}

/** library.json as a Library: parsing uses its JSON schema exactly as written. */
export const fixtureLibrary: Library = {
  ...createLibrary({
    components: Object.entries(spec.components).map(([name, { signature, description }]) =>
      defineComponent({
        name,
        description,
        props: propsOf(
          spec.schema.$defs[name],
          new Set([...signature.matchAll(/(\w+)\??: \$binding</g)].map((m) => m[1])),
        ),
        component: null,
      }),
    ),
    actions: Object.entries(spec.schema.actions ?? {}).map(([name, a]) =>
      defineAction({ name, description: a.description ?? '', params: propsOf(a.params) }),
    ),
    functions: Object.entries(spec.schema.functions ?? {}).map(([name, f]) => {
      const fn = FUNCTION_BODIES[name];
      if (!fn) throw new Error(`library.json declares @${name}, which this runner does not implement`);
      return defineFunction({ name, description: f.description ?? '', params: propsOf(f.params), fn });
    }),
    root: spec.root,
  }),
  toJSONSchema: () => spec.schema,
};
