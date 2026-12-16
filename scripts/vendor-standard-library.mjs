// Regenerates src/renderer/standard/openui-standard-library.json from OpenUI's
// standard React library. It needs React, so run it from a scratch folder:
//
//   mkdir /tmp/std && cd /tmp/std && npm init -y >/dev/null
//   npm install @openuidev/react-ui@0.20.6 react@19 react-dom@19
//   node <repo>/scripts/vendor-standard-library.mjs > <repo>/src/renderer/standard/openui-standard-library.json
//
// toSpec() is the same format as the official conformance suite's library.json.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(pathToFileURL(process.cwd() + '/').href);
const reactUiEntry = require.resolve('@openuidev/react-ui');
const reactUiRoot = reactUiEntry.slice(0, reactUiEntry.lastIndexOf(`${path.sep}dist${path.sep}`));
const reactUiPackage = JSON.parse(readFileSync(path.join(reactUiRoot, 'package.json'), 'utf8'));
const { openuiLibrary } = await import(pathToFileURL(reactUiEntry).href);

const spec = {
  id: 'openui-react-ui',
  version: reactUiPackage.version,
  ...openuiLibrary.toSpec(),
};
process.stdout.write(JSON.stringify(spec, null, 2) + '\n');
