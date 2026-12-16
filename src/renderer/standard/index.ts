// OpenUI's standard component library (the 82 components @openuidev/react-ui ships), as a
// lang-core Library this renderer parses and evaluates against. The signatures and schema are
// vendored from react-ui by scripts/vendor-standard-library.mjs; see NOTICE.md.
import { libraryFromSpec, type LibrarySpec } from '../librarySpec.ts';
import spec from './openui-standard-library.json';

export const standardLibrarySpec = spec as unknown as LibrarySpec & { id: string; version: string };
export const standardLibrary = libraryFromSpec(standardLibrarySpec);
export { translateStandard, TRANSLATED_COMPONENTS } from './translate.ts';
