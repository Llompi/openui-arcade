import { drawPixelText, measureTextWidth, resolveTone, type ToneName } from './pixelDraw.ts';
import type {
  BarChartProps,
  GaugeProps,
  LineChartProps,
  ProgressBarProps,
  RadarChartProps,
  Rect,
  ThemePalette,
} from './types.ts';

export function resolveToneColor(theme: ThemePalette, tone?: ToneName): string {
  return resolveTone(theme, tone);
}

function clampAnim(animT = 1): number {
  if (!Number.isFinite(animT)) return 1;
  return Math.max(0, Math.min(1, animT));
}

function safeLabels(labels: unknown): string[] {
  return Array.isArray(labels) ? labels.map((l) => String(l ?? '')) : [];
}

function safeSeries(series: unknown): Array<{ label: string; values: number[]; color?: string }> {
  if (!Array.isArray(series)) return [];
  const out: Array<{ label: string; values: number[]; color?: string }> = [];
  for (const item of series) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const values = Array.isArray(rec.values)
      ? rec.values.map((v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0))
      : [];
    out.push({
      label: typeof rec.label === 'string' ? rec.label : String(rec.label ?? ''),
      values,
      color: typeof rec.color === 'string' ? rec.color : undefined,
    });
  }
  return out;
}

export function drawProgressBar(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: ProgressBarProps,
  theme: ThemePalette,
  animT = 1,
): void {
  if (rect.w <= 8 || rect.h <= 8) return;
  const t = clampAnim(animT);
  const max = Math.max(1, props.max ?? 100);
  const value = Math.max(0, Math.min(max, props.value));
  const ratio = (value / max) * t;
  const segments = Math.max(4, Math.round(props.segments ?? 10));

  const hasTopRow = Boolean(props.label) || props.showValue !== false;
  const barY = Math.round(rect.y + (hasTopRow ? 16 : 3));
  const barH = Math.max(10, Math.round(rect.h - (hasTopRow ? 20 : 6)));

  const showVal = props.showValue !== false;
  const valText = showVal ? `${Math.round(value)}/${Math.round(max)}` : '';
  let fontSize = 9;
  const valW = showVal ? measureTextWidth(ctx, valText, fontSize, theme.fontFamily) : 0;
  let lblText = props.label ?? '';
  if (lblText && valW + measureTextWidth(ctx, lblText, fontSize, theme.fontFamily) > rect.w - 8) {
    fontSize = 8;
    const availLbl = Math.max(24, rect.w - measureTextWidth(ctx, valText, fontSize, theme.fontFamily) - 10);
    while (lblText.length > 1 && measureTextWidth(ctx, `${lblText}…`, fontSize, theme.fontFamily) > availLbl) {
      lblText = lblText.slice(0, -1);
    }
    if (lblText !== (props.label ?? '')) lblText = `${lblText}…`;
  }

  if (lblText) {
    drawPixelText(ctx, lblText, rect.x, rect.y + 2, theme.text, fontSize, theme.fontFamily, 'left');
  }
  if (showVal) {
    drawPixelText(
      ctx,
      valText,
      rect.x + rect.w,
      rect.y + 2,
      theme.textMuted,
      fontSize,
      theme.fontFamily,
      'right',
    );
  }

  const bx = Math.round(rect.x);
  const bw = Math.round(rect.w);
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(bx, barY, bw, barH);
  ctx.strokeStyle = theme.borderInner;
  ctx.lineWidth = 1;
  ctx.strokeRect(bx, barY, bw, barH);

  const gap = 2;
  const innerW = Math.max(4, bw - 6);
  const segW = Math.max(2, (innerW - gap * (segments - 1)) / segments);
  const filledCount = Math.round(segments * ratio);
  const fillColor = resolveToneColor(theme, props.tone);

  for (let i = 0; i < segments; i++) {
    const sx = Math.round(bx + 3 + i * (segW + gap));
    const sw = Math.max(1, Math.floor(segW));
    ctx.fillStyle = i < filledCount ? fillColor : theme.panelBgAlt;
    ctx.fillRect(sx, barY + 3, sw, Math.max(2, barH - 6));
  }
}

export function drawGauge(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: GaugeProps,
  theme: ThemePalette,
  animT = 1,
): void {
  if (rect.w <= 16 || rect.h <= 16) return;
  const t = clampAnim(animT);
  const min = props.min ?? 0;
  const max = Math.max(min + 1, props.max ?? 100);
  const clamped = Math.max(min, Math.min(max, props.value));
  const norm = ((clamped - min) / (max - min)) * t;

  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(rect.y + rect.h * 0.68);
  const radius = Math.max(18, Math.round(Math.min(rect.w * 0.34, rect.h * 0.5)));
  const activeColor = resolveToneColor(theme, props.tone);

  ctx.save();
  // Background track arc
  ctx.lineWidth = 9;
  ctx.lineCap = 'butt';
  ctx.strokeStyle = theme.panelBgAlt;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, Math.PI, Math.PI * 2);
  ctx.stroke();

  // Active arc
  if (norm > 0) {
    ctx.strokeStyle = activeColor;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, Math.PI, Math.PI + Math.PI * norm);
    ctx.stroke();
  }

  // Pixel ticks along semicircle
  ctx.fillStyle = theme.textMuted;
  for (let i = 0; i <= 4; i++) {
    const ang = Math.PI + (Math.PI * i) / 4;
    const tx = Math.round(cx + Math.cos(ang) * (radius + 8));
    const ty = Math.round(cy + Math.sin(ang) * (radius + 8));
    ctx.fillRect(tx - 1, ty - 1, 2, 2);
  }

  // Needle
  const needleAng = Math.PI + Math.PI * norm;
  ctx.strokeStyle = theme.text;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(
    Math.round(cx + Math.cos(needleAng) * (radius - 6)),
    Math.round(cy + Math.sin(needleAng) * (radius - 6)),
  );
  ctx.stroke();

  ctx.fillStyle = activeColor;
  ctx.fillRect(cx - 3, cy - 3, 6, 6);
  ctx.restore();

  const unit = props.unit ?? '%';
  drawPixelText(
    ctx,
    `${Math.round(clamped * t)}${unit}`,
    cx,
    cy - Math.round(radius * 0.52),
    theme.text,
    12,
    theme.fontFamily,
    'center',
  );
  drawPixelText(ctx, props.label, cx, Math.round(rect.y + rect.h - 16), theme.textMuted, 9, theme.fontFamily, 'center');
}

export function drawBarChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: BarChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  if (rect.w <= 20 || rect.h <= 20) return;
  const t = clampAnim(animT);
  if (props.title) {
    drawPixelText(ctx, props.title, rect.x + 4, rect.y + 4, theme.accent, 10, theme.fontFamily);
  }

  const labels = safeLabels(props.labels);
  const series = safeSeries(props.series);
  if (labels.length === 0 || series.length === 0) return;

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const maxVal = Math.max(1, props.maxValue ?? Math.max(1, ...allVals, 1));
  const topOffset = props.title ? 24 : 10;
  const legendOffset = series.length > 1 ? 14 : 0;
  const plotX = Math.round(rect.x + 8);
  const plotY = Math.round(rect.y + topOffset);
  const plotW = Math.max(20, Math.round(rect.w - 16));
  const plotH = Math.max(24, Math.round(rect.h - topOffset - 22 - legendOffset));

  // Subtle horizontal grid + baseline
  ctx.fillStyle = theme.panelBgAlt;
  ctx.fillRect(plotX, plotY + Math.round(plotH * 0.5), plotW, 1);
  ctx.fillStyle = theme.borderInner;
  ctx.fillRect(plotX, plotY + plotH, plotW, 2);

  const groupW = plotW / labels.length;
  for (let i = 0; i < labels.length; i++) {
    const gx = plotX + i * groupW;
    const padGroup = Math.max(4, groupW * 0.16);
    const availBarW = Math.max(4, groupW - padGroup * 2);
    const barW = Math.max(3, availBarW / series.length);

    for (let s = 0; s < series.length; s++) {
      const val = Math.max(0, series[s].values[i] ?? 0);
      const bh = Math.round((val / maxVal) * plotH * t);
      const bx = Math.round(gx + padGroup + s * barW);
      const by = Math.round(plotY + plotH - bh);
      const bw = Math.max(2, Math.floor(barW - 2));
      ctx.fillStyle = series[s].color ?? theme.chartPalette[s % theme.chartPalette.length];
      ctx.fillRect(bx, by, bw, bh);
      if (bh > 8 && bw >= 12) {
        drawPixelText(ctx, String(Math.round(val)), bx + bw / 2, Math.max(plotY, by - 11), theme.text, 7, theme.fontFamily, 'center');
      }
    }

    drawPixelText(
      ctx,
      labels[i].slice(0, 8),
      gx + groupW / 2,
      plotY + plotH + 5,
      theme.textMuted,
      8,
      theme.fontFamily,
      'center',
    );
  }

  if (series.length > 1) {
    let lx = plotX;
    const ly = Math.round(rect.y + rect.h - 12);
    for (let s = 0; s < series.length; s++) {
      const color = series[s].color ?? theme.chartPalette[s % theme.chartPalette.length];
      ctx.fillStyle = color;
      ctx.fillRect(lx, ly, 8, 8);
      drawPixelText(ctx, series[s].label.slice(0, 12), lx + 11, ly, theme.textMuted, 7, theme.fontFamily);
      lx += Math.min(120, series[s].label.length * 7 + 24);
    }
  }
}

export function drawLineChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: LineChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  if (rect.w <= 20 || rect.h <= 20) return;
  const t = clampAnim(animT);
  if (props.title) {
    drawPixelText(ctx, props.title, rect.x + 4, rect.y + 4, theme.accent, 10, theme.fontFamily);
  }

  const labels = safeLabels(props.labels);
  const series = safeSeries(props.series);
  if (labels.length === 0 || series.length === 0) return;

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const minVal = props.minValue ?? Math.min(0, ...allVals);
  const maxVal = props.maxValue ?? Math.max(minVal + 1, ...allVals);
  const span = Math.max(1, maxVal - minVal);

  const topOffset = props.title ? 24 : 10;
  const plotX = Math.round(rect.x + 12);
  const plotY = Math.round(rect.y + topOffset);
  const plotW = Math.max(20, Math.round(rect.w - 24));
  const plotH = Math.max(24, Math.round(rect.h - topOffset - 24));

  // Pixel grid
  ctx.fillStyle = theme.panelBgAlt;
  for (let g = 0; g <= 2; g++) {
    ctx.fillRect(plotX, Math.round(plotY + (plotH * g) / 2), plotW, 1);
  }

  const stepX = labels.length > 1 ? plotW / (labels.length - 1) : 0;
  const visibleCount = Math.max(1, Math.ceil(labels.length * t));

  for (let s = 0; s < series.length; s++) {
    const color = series[s].color ?? theme.chartPalette[s % theme.chartPalette.length];
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < visibleCount; i++) {
      const val = series[s].values[i] ?? minVal;
      const px = Math.round(plotX + i * stepX);
      const py = Math.round(plotY + plotH - ((val - minVal) / span) * plotH);
      pts.push({ x: px, y: py });
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = color;
    for (const pt of pts) {
      ctx.fillRect(pt.x - 2, pt.y - 2, 5, 5);
    }
  }

  for (let i = 0; i < labels.length; i++) {
    const lx = Math.round(plotX + i * stepX);
    drawPixelText(ctx, labels[i].slice(0, 6), lx, plotY + plotH + 5, theme.textMuted, 8, theme.fontFamily, 'center');
  }
}

export function drawRadarChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: RadarChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  if (rect.w <= 24 || rect.h <= 24) return;
  const t = clampAnim(animT);
  if (props.title) {
    drawPixelText(ctx, props.title, rect.x + 4, rect.y + 4, theme.accent, 10, theme.fontFamily);
  }

  const axes = safeLabels(props.axes);
  const series = safeSeries(props.series);
  if (axes.length < 3 || series.length === 0) return;

  const allVals = series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
  const maxVal = Math.max(1, props.maxValue ?? Math.max(1, ...allVals, 1));
  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(rect.y + (props.title ? rect.h * 0.57 : rect.h * 0.5));
  const radius = Math.max(18, Math.round(Math.min(rect.w, rect.h) * 0.31));

  ctx.save();
  // 3 concentric rings
  ctx.strokeStyle = theme.panelBgAlt;
  ctx.lineWidth = 1;
  for (let ring = 1; ring <= 3; ring++) {
    const rr = (radius * ring) / 3;
    ctx.beginPath();
    for (let i = 0; i < axes.length; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / axes.length;
      const px = Math.round(cx + Math.cos(ang) * rr);
      const py = Math.round(cy + Math.sin(ang) * rr);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
  }

  // Spokes + axis labels
  for (let i = 0; i < axes.length; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI * 2) / axes.length;
    ctx.strokeStyle = theme.panelBgAlt;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(Math.round(cx + Math.cos(ang) * radius), Math.round(cy + Math.sin(ang) * radius));
    ctx.stroke();

    const lx = Math.round(cx + Math.cos(ang) * (radius + 14));
    const ly = Math.round(cy + Math.sin(ang) * (radius + 12) - 4);
    drawPixelText(ctx, axes[i].slice(0, 7), lx, ly, theme.textMuted, 8, theme.fontFamily, 'center');
  }

  // Data polygons
  for (let s = 0; s < series.length; s++) {
    const color = series[s].color ?? theme.chartPalette[s % theme.chartPalette.length];
    ctx.beginPath();
    for (let i = 0; i < axes.length; i++) {
      const ang = -Math.PI / 2 + (i * Math.PI * 2) / axes.length;
      const ratio = Math.max(0, Math.min(1, (series[s].values[i] ?? 0) / maxVal)) * t;
      const px = Math.round(cx + Math.cos(ang) * radius * ratio);
      const py = Math.round(cy + Math.sin(ang) * radius * ratio);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  ctx.restore();
}
