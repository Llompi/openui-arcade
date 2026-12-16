// Streams every program one character at a time, so the renderer sees every prefix of it, and
// draws a phone-sized frame after each character. No prefix may fail to draw, and the finished
// stream must hold exactly what parsing the whole text at once holds.
import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import type { Library, OpenUIError } from '@openuidev/lang-core';
import { buildGambitOpenUI, createInitialGambitRun } from '../../game/gambitRun.ts';
import { REPLAY_SCENES } from '../../game/replays.ts';
import { OpenUICanvasRenderer } from '../canvasRenderer.ts';
import { arcadeLibrary } from '../spec.ts';
import { FIXTURE_CASES, fixtureLibrary } from './conformance/fixtures.ts';
import { createRecordingCanvas } from './conformance/recordingCanvas.ts';

const PHONE = { x: 0, y: 0, w: 390, h: 844 };

interface Program {
  name: string;
  library: Library;
  text: string;
}

const programs: Program[] = [
  ...FIXTURE_CASES.filter(({ files }) => !files['validation.json']).map(({ id, files }) => ({
    name: `conformance ${id}`,
    library: fixtureLibrary,
    text: files['chunks.json'] ? (JSON.parse(files['chunks.json']) as string[]).join('') : files['input.oui'],
  })),
  ...Object.entries(REPLAY_SCENES).map(([name, scene]) => ({
    name: `arcade replay ${name}`,
    library: arcadeLibrary,
    text: scene.openui,
  })),
  { name: 'arcade gambit run opener', library: arcadeLibrary, text: buildGambitOpenUI(createInitialGambitRun(7)) },
];

function snapshot(renderer: OpenUICanvasRenderer, errors: OpenUIError[]) {
  const meta = renderer.getParseResult()?.meta;
  return JSON.parse(
    JSON.stringify({
      root: renderer.getEvaluatedRoot(),
      errors: errors.map(({ code, statementId }) => ({ code, statementId })),
      unresolved: meta?.unresolved,
      orphaned: meta?.orphaned,
      incomplete: meta?.incomplete,
    }),
  );
}

describe('every prefix of a stream draws, and the end matches a whole parse', () => {
  it('covers the conformance programs and the game screens', () => {
    expect(programs.length).toBeGreaterThan(60);
  });

  for (const { name, library, text } of programs) {
    it(name, () => {
      const drawFailures: string[] = [];
      const originalError = console.error;
      console.error = (...args: unknown[]) => drawFailures.push(args.map(String).join(' '));
      let streamedErrors: OpenUIError[] = [];
      const streamed = new OpenUICanvasRenderer({
        library,
        crt: false,
        onError: (e) => (streamedErrors = e),
      });
      try {
        for (let i = 0; i < text.length; i++) {
          streamed.appendChunk(text[i], i === text.length - 1);
          streamed.render(createRecordingCanvas().ctx, PHONE, i);
          if (drawFailures.length) {
            drawFailures.unshift(`after ${i + 1} of ${text.length} characters:`);
            break;
          }
        }
      } finally {
        console.error = originalError;
      }
      expect(drawFailures).toEqual([]);

      let batchErrors: OpenUIError[] = [];
      const batch = new OpenUICanvasRenderer({ library, crt: false, onError: (e) => (batchErrors = e) });
      batch.setSource(text, true);
      expect(isDeepStrictEqual(snapshot(streamed, streamedErrors), snapshot(batch, batchErrors))).toBe(true);
      streamed.dispose();
      batch.dispose();
    });
  }
});
