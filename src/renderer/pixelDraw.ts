import type { Rect, ThemePalette } from './types.ts';

export type ToneName = 'accent' | 'success' | 'warning' | 'danger' | 'info';

export function resolveTone(theme: ThemePalette, tone?: ToneName): string {
  switch (tone) {
    case 'success':
      return theme.success;
    case 'warning':
      return theme.warning;
    case 'danger':
      return theme.danger;
    case 'info':
      return theme.info;
    case 'accent':
    default:
      return theme.accent;
  }
}

export function drawNineSliceFrame(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  theme: ThemePalette,
  options?: {
    bg?: string;
    borderColor?: string;
    highlighted?: boolean;
    shadow?: boolean;
    borderWidth?: number;
  },
): void {
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  const w = Math.round(rect.w);
  const h = Math.round(rect.h);
  if (w < 8 || h < 8) return;

  const bw = options?.borderWidth ?? 2;
  const bg = options?.bg ?? theme.panelBg;
  const inner = options?.highlighted ? theme.borderHighlight : (options?.borderColor ?? theme.borderInner);

  if (options?.shadow !== false) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(x + 3, y + 3, w, h);
  }

  // Outer dark frame
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(x, y, w, h);

  // Inner RPG bevel border
  ctx.fillStyle = inner;
  ctx.fillRect(x + bw, y + bw, w - bw * 2, h - bw * 2);

  // Panel interior
  ctx.fillStyle = bg;
  ctx.fillRect(x + bw * 2, y + bw * 2, w - bw * 4, h - bw * 4);

  // Corner pixel rivets for 16-bit SNES RPG look
  const rivetSize = bw;
  ctx.fillStyle = theme.borderHighlight;
  ctx.fillRect(x + bw * 2 + 1, y + bw * 2 + 1, rivetSize, rivetSize);
  ctx.fillRect(x + w - bw * 2 - rivetSize - 1, y + bw * 2 + 1, rivetSize, rivetSize);
  ctx.fillRect(x + bw * 2 + 1, y + h - bw * 2 - rivetSize - 1, rivetSize, rivetSize);
  ctx.fillRect(x + w - bw * 2 - rivetSize - 1, y + h - bw * 2 - rivetSize - 1, rivetSize, rivetSize);
}

export function measureTextWidth(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  fontSizePx: number,
  fontFamily: string,
): number {
  if (!text) return 0;
  if (ctx) {
    ctx.font = `${fontSizePx}px ${fontFamily}`;
    return ctx.measureText(text).width;
  }
  return text.length * fontSizePx * 0.72;
}

export function wrapPixelText(
  ctx: CanvasRenderingContext2D | null,
  text: string,
  maxWidth: number,
  fontSizePx: number,
  fontFamily: string,
): string[] {
  if (!text) return [''];
  const safeWidth = Math.max(40, maxWidth);
  const paragraphs = String(text).split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (measureTextWidth(ctx, candidate, fontSizePx, fontFamily) <= safeWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        // Hard-break a single long word if it exceeds safeWidth
        if (measureTextWidth(ctx, word, fontSizePx, fontFamily) > safeWidth) {
          let chunk = '';
          for (const ch of word) {
            const next = chunk + ch;
            if (measureTextWidth(ctx, next, fontSizePx, fontFamily) > safeWidth && chunk) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk = next;
            }
          }
          current = chunk;
        } else {
          current = word;
        }
      }
    }
    if (current) lines.push(current);
  }
  return lines.length > 0 ? lines : [''];
}

export function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  fontSizePx: number,
  fontFamily: string,
  align: CanvasTextAlign = 'left',
): void {
  ctx.save();
  ctx.font = `${fontSizePx}px ${fontFamily}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillText(text, Math.round(x), Math.round(y));
  ctx.restore();
}

export function fitPixelText(
  ctx: CanvasRenderingContext2D | null,
  rawText: string,
  maxWidth: number,
  maxFontPx: number,
  minFontPx: number,
  fontFamily: string,
): { text: string; fontSize: number } {
  const safeMax = Math.max(16, maxWidth);
  for (let size = maxFontPx; size >= minFontPx; size -= 1) {
    if (measureTextWidth(ctx, rawText, size, fontFamily) <= safeMax) {
      return { text: rawText, fontSize: size };
    }
  }
  const ellipsis = '...';
  let truncated = rawText;
  while (
    truncated.length > 1 &&
    measureTextWidth(ctx, `${truncated}${ellipsis}`, minFontPx, fontFamily) > safeMax
  ) {
    truncated = truncated.slice(0, -1);
  }
  const finalText = truncated.length < rawText.length ? `${truncated.trimEnd()}${ellipsis}` : truncated;
  return { text: finalText, fontSize: minFontPx };
}

export function drawFittedPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  color: string,
  maxFontPx: number,
  minFontPx: number,
  fontFamily: string,
  align: CanvasTextAlign = 'left',
): void {
  const fitted = fitPixelText(ctx, text, maxWidth, maxFontPx, minFontPx, fontFamily);
  drawPixelText(ctx, fitted.text, x, y, color, fitted.fontSize, fontFamily, align);
}

export function drawCRTScanlines(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  alpha: number,
): void {
  const x = Math.round(rect.x);
  const y = Math.round(rect.y);
  const w = Math.round(rect.w);
  const h = Math.round(rect.h);
  if (w <= 0 || h <= 0 || alpha <= 0) return;

  ctx.save();
  ctx.fillStyle = `rgba(0, 0, 0, ${alpha.toFixed(3)})`;
  for (let sy = y; sy < y + h; sy += 3) {
    ctx.fillRect(x, sy, w, 1);
  }

  // Subtle CRT corner vignette
  const grad = ctx.createRadialGradient(
    x + w / 2,
    y + h / 2,
    Math.min(w, h) * 0.35,
    x + w / 2,
    y + h / 2,
    Math.max(w, h) * 0.72,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}

export function drawPixelScrollbar(
  ctx: CanvasRenderingContext2D,
  viewport: Rect,
  scrollOffset: number,
  maxScroll: number,
  theme: ThemePalette,
): void {
  if (maxScroll <= 1) return;
  const trackW = 8;
  const trackX = Math.round(viewport.x + viewport.w - trackW - 4);
  const trackY = Math.round(viewport.y + 8);
  const trackH = Math.max(24, Math.round(viewport.h - 16));

  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(trackX, trackY, trackW, trackH);

  const ratio = viewport.h / (viewport.h + maxScroll);
  const thumbH = Math.max(18, Math.round(trackH * ratio));
  const progress = Math.min(1, Math.max(0, scrollOffset / maxScroll));
  const thumbY = Math.round(trackY + (trackH - thumbH) * progress);

  ctx.fillStyle = theme.accent;
  ctx.fillRect(trackX + 1, thumbY, trackW - 2, thumbH);
}
