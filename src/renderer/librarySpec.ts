// Builds a Library from a library spec: the JSON format of OpenUI's conformance suite
// (library.json) and of `library.toSpec()`. Parsing and evaluation use the spec's JSON
// schema exactly as written, so a renderer can follow a library without its React code.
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

export interface LibrarySpec {
  root: string;
  schema: LibraryJSONSchema & {
    $defs: Record<string, Params>;
    actions?: Record<string, { description?: string; params: Params }>;
    functions?: Record<string, { description?: string; params: Params }>;
  };
  components: Record<string, { signature: string; description: string }>;
}

// Only each prop's key and order matter, with the reactive mark on props whose
// signature says $binding<.
function propsOf({ properties = {} }: Params, bindable = new Set<string>()) {
  const shape = Object.keys(properties).map((key) => {
    const prop = z.any();
    if (bindable.has(key)) markReactive(prop);
    return [key, prop] as const;
  });
  return z.object(Object.fromEntries(shape));
}

export function libraryFromSpec(
  spec: LibrarySpec,
  functionBodies: Record<string, (args: Dict) => unknown> = {},
): Library {
  const library = createLibrary({
    components: Object.entries(spec.components).map(([name, { signature, description }]) => {
      const params = spec.schema.$defs[name];
      if (!params) throw new Error(`Library spec has no schema for component ${name}`);
      return defineComponent({
        name,
        description,
        props: propsOf(params, new Set([...signature.matchAll(/(\w+)\??: \$binding</g)].map((m) => m[1]))),
        component: null,
      });
    }),
    actions: Object.entries(spec.schema.actions ?? {}).map(([name, a]) =>
      defineAction({ name, description: a.description ?? '', params: propsOf(a.params) }),
    ),
    functions: Object.entries(spec.schema.functions ?? {}).map(([name, f]) => {
      const fn = functionBodies[name];
      if (!fn) throw new Error(`Library spec declares @${name}, which has no function body here`);
      return defineFunction({ name, description: f.description ?? '', params: propsOf(f.params), fn });
    }),
    root: spec.root,
  });
  return { ...library, toJSONSchema: () => spec.schema };
}
