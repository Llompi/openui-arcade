# openui-arcade

Native HTML5 Canvas 2D pixel-art renderer for OpenUI Lang (`@openuidev/lang-core`) + TypeSafe Jev System-1 showcase.

- Typecheck: `npm run typecheck`
- Tests: `npx vitest run <file>` or `npm test`
- Build: `npm run build`
- Never inspect `node_modules/` inside Weave worktrees or store API keys/secrets in the repo.
- Follow the exact module boundaries and types in `src/renderer/types.ts` and `src/renderer/spec.ts`.
- Commit your changes on your branch before finishing.

## Engineering & Quality Standards (Enforced)
- **Core coding rules:** YAGNI, DRY (extract after the second duplication, not before), Fail Fast (no empty `catch {}` blocks, no swallowed errors, no silent fallbacks to default values), Simple First, Delete Aggressively, Semantic Naming.
- **Comments:** Describe what the code does and why, never what changed in a conversation. Never write comment-only limitations (`TODO`, `FIXME`, `hack`, `workaround`, `for now`, `good enough`, `roughly`, `approximat*`) without citing the test that measures it (`// measured: <test path>`) or listing it in `OPEN_GAPS` in `src/renderer/__tests__/quality-guard.test.ts`.
- **Failing-first tests:** Every bug fix ships with a test that fails on the old code and passes on the new. Never tune expected values, tolerances, or fixtures to force a pass.
- **No overclaims:** Never report success/complete/done for a run that was truncated, timed out, or fell back silently. Quote only measured numbers from real runs.
- **UI & Canvas Visual Rules:** Bound every canvas label with `fitPixelText` / `drawFittedPixelText` or `wrapPixelText`; never use `transparent` on framed buttons; never use glyphs missing from `"Press Start 2P"`; verify directly at real viewport sizes (`390x844` mobile & desktop).
- **Quality guard:** `src/renderer/__tests__/quality-guard.test.ts` fails CI if empty catches or un-cited limitation comments appear in `src/` (excluding `__tests__`).
