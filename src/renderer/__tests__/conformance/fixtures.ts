// Loads OpenUI's official 1.0 conformance suite (conformance/openui-1.0, copied unchanged) and
// builds its test library, the way the reference runners in thesysdev/openui do.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { libraryFromSpec, type LibrarySpec } from '../../librarySpec.ts';

type Dict = Record<string, unknown>;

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

const spec = JSON.parse(readFixture('library.json')) as LibrarySpec;

export const FIXTURE_ROOT = spec.root;
export const FIXTURE_SCHEMA = spec.schema;

// The suite leaves function bodies to the runner (fixtures README, "The test library").
const FUNCTION_BODIES: Record<string, (args: Dict) => unknown> = {
  Upper: ({ text }) => String(text ?? '').toUpperCase(),
};

/** library.json as a Library: parsing uses its JSON schema exactly as written. */
export const fixtureLibrary = libraryFromSpec(spec, FUNCTION_BODIES);
