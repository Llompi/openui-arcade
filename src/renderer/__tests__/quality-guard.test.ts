import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

export const OPEN_GAPS: Array<{
  file: string;
  line: number;
  reason: string;
  measureWith: string;
}> = [];

const HERE = dirname(fileURLToPath(import.meta.url));
const SRC_DIR = resolve(HERE, '..', '..');
const REPO_ROOT = resolve(SRC_DIR, '..');

function toPosix(path: string): string {
  return path.split(sep).join('/');
}

function relativeToRepo(absPath: string): string {
  return toPosix(resolve(absPath).slice(REPO_ROOT.length + 1));
}

function collectSourceFiles(): string[] {
  const files: string[] = [];
  const visit = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) {
        if (entry.name === '__tests__') continue;
        visit(join(dir, entry.name));
      } else if (
        entry.isFile() &&
        entry.name.endsWith('.ts') &&
        !entry.name.endsWith('.test.ts')
      ) {
        files.push(join(dir, entry.name));
      }
    }
  };
  visit(SRC_DIR);
  return files;
}

function lineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

function findEmptyCatches(source: string): number[] {
  const re = /\bcatch\s*(?:\([^)]*\))?\s*\{/g;
  const lines: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    let depth = 1;
    let i = match.index + match[0].length;
    const bodyStart = i;
    while (i < source.length && depth > 0) {
      if (source[i] === '{') depth++;
      else if (source[i] === '}') depth--;
      i++;
    }
    const body = source.slice(bodyStart, Math.max(bodyStart, i - 1));
    const stripped = body
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .trim();
    if (stripped === '') {
      lines.push(lineAt(source, match.index));
    }
  }
  return lines;
}

interface SourceComment {
  line: number;
  text: string;
}

function extractComments(source: string): SourceComment[] {
  const comments: SourceComment[] = [];
  const length = source.length;
  let index = 0;
  let line = 1;

  while (index < length) {
    const char = source[index];
    const next = source[index + 1];

    if (char === '\n') {
      line++;
      index++;
      continue;
    }

    if (char === '"' || char === "'" || char === '`') {
      const quote = char;
      index++;
      while (index < length) {
        if (source[index] === '\\') {
          if (source[index + 1] === '\n') line++;
          index += 2;
          continue;
        }
        if (source[index] === '\n') line++;
        if (source[index] === quote) {
          index++;
          break;
        }
        index++;
      }
      continue;
    }

    if (char === '/' && next === '/') {
      const startLine = line;
      index += 2;
      let text = '';
      while (index < length && source[index] !== '\n') {
        text += source[index];
        index++;
      }
      comments.push({ line: startLine, text });
      continue;
    }

    if (char === '/' && next === '*') {
      const startLine = line;
      index += 2;
      let text = '';
      while (index < length && !(source[index] === '*' && source[index + 1] === '/')) {
        if (source[index] === '\n') line++;
        text += source[index];
        index++;
      }
      index += 2;
      comments.push({ line: startLine, text });
      continue;
    }

    index++;
  }

  return comments;
}

const LIMITATION_PATTERNS: Array<{ label: string; re: RegExp }> = [
  { label: 'TODO', re: /\bTODO\b/i },
  { label: 'FIXME', re: /\bFIXME\b/i },
  { label: 'XXX', re: /\bXXX\b/i },
  { label: 'hack', re: /\bhack\b/i },
  { label: 'workaround', re: /\bworkaround\b/i },
  { label: 'for now', re: /\bfor now\b/i },
  { label: 'good enough', re: /\bgood enough\b/i },
  { label: 'roughly', re: /\broughly\b/i },
  { label: 'approximat', re: /\bapproximat/i },
  { label: 'assumes ', re: /\bassumes\s/i },
  { label: 'should be fine', re: /\bshould be fine\b/i },
  { label: 'known limitation', re: /\bknown limitation\b/i },
  { label: 'best effort', re: /\bbest effort\b/i },
];

function matchedLimitations(text: string): string[] {
  const labels: string[] = [];
  for (const { label, re } of LIMITATION_PATTERNS) {
    if (re.test(text)) labels.push(label);
  }
  return labels;
}

function citedMeasuredTest(commentText: string): string | null {
  const match = /measured:\s*(\S+)/.exec(commentText);
  return match ? match[1] : null;
}

function citedTestExists(citation: string): boolean {
  const candidate = resolve(REPO_ROOT, citation);
  if (!candidate.startsWith(SRC_DIR)) return false;
  try {
    readFileSync(candidate);
    return true;
  } catch {
    return false;
  }
}

function gapMatches(file: string, line: number): boolean {
  return OPEN_GAPS.some((gap) => gap.file === file && gap.line === line);
}

describe('quality guard: source hygiene under src/ (excluding __tests__)', () => {
  const sourceFiles = collectSourceFiles().map((abs) => ({
    abs,
    file: relativeToRepo(abs),
    text: readFileSync(abs, 'utf8'),
  }));

  it('contains no bare empty catch blocks', () => {
    const violations: string[] = [];
    for (const { file, text } of sourceFiles) {
      for (const line of findEmptyCatches(text)) {
        violations.push(`${file}:${line} has an empty catch block`);
      }
    }
    expect(
      violations,
      `Empty catch blocks swallow errors (Fail Fast). Give each catch a body or rethrow:\n${violations.join('\n')}`,
    ).toEqual([]);
  });

  it('contains no un-cited limitation comments', () => {
    const violations: string[] = [];
    for (const { file, text } of sourceFiles) {
      for (const comment of extractComments(text)) {
        const labels = matchedLimitations(comment.text);
        if (labels.length === 0) continue;
        if (gapMatches(file, comment.line)) continue;
        const citation = citedMeasuredTest(comment.text);
        if (citation !== null && citedTestExists(citation)) continue;
        violations.push(
          `${file}:${comment.line} [${labels.join(', ')}] -> ${comment.text.trim()}`,
        );
      }
    }
    expect(
      violations,
      [
        'Un-cited limitation comments are not allowed in src/ (excluding __tests__).',
        'Either cite the measuring test with `// measured: <test path under src/>`',
        'or register the exact file and line in OPEN_GAPS in this file.',
        ...violations,
      ].join('\n'),
    ).toEqual([]);
  });

  it('every OPEN_GAPS entry points to a real file with a reason and measureWith', () => {
    const violations: string[] = [];
    for (const gap of OPEN_GAPS) {
      const abs = resolve(REPO_ROOT, gap.file);
      let exists = false;
      try {
        readFileSync(abs);
        exists = true;
      } catch {
        exists = false;
      }
      if (!exists || !abs.startsWith(SRC_DIR)) {
        violations.push(`OPEN_GAPS entry file does not exist under src/: ${gap.file}`);
      }
      if (gap.reason.trim() === '') {
        violations.push(`OPEN_GAPS entry ${gap.file}:${gap.line} has an empty reason`);
      }
      if (gap.measureWith.trim() === '') {
        violations.push(`OPEN_GAPS entry ${gap.file}:${gap.line} has an empty measureWith`);
      }
    }
    expect(violations, violations.join('\n')).toEqual([]);
  });

  it('never uses the unsupported ★ glyph in canvas-rendered modules', () => {
    const violations: string[] = [];
    for (const { file, text } of sourceFiles) {
      if (!file.startsWith('src/renderer/') && !file.startsWith('src/game/')) continue;
      const index = text.indexOf('★');
      if (index !== -1) {
        violations.push(`${file}:${lineAt(text, index)} contains the unsupported ★ glyph`);
      }
    }
    expect(
      violations,
      `The ★ glyph is missing from "Press Start 2P" and must not be rendered:\n${violations.join('\n')}`,
    ).toEqual([]);
  });
});
