import { drawPixelText, measureTextWidth, resolveTone, type ToneName } from './pixelDraw.ts';
import type {
  BarChartProps,
  ChartSlice,
  GaugeProps,
  LineChartProps,
  PieChartProps,
  ProgressBarProps,
  RadarChartProps,
  Rect,
  ScatterChartProps,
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

function seriesColor(theme: ThemePalette, series: { color?: string }, index: number): string {
  return series.color ?? theme.chartPalette[index % theme.chartPalette.length];
}

/** One row of colour keys along the bottom edge of a chart. */
function drawLegend(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  entries: Array<{ label: string; color?: string }>,
  theme: ThemePalette,
): void {
  let lx = Math.round(rect.x + 8);
  const ly = Math.round(rect.y + rect.h - 12);
  for (let i = 0; i < entries.length && lx < rect.x + rect.w - 20; i++) {
    ctx.fillStyle = seriesColor(theme, entries[i], i);
    ctx.fillRect(lx, ly, 8, 8);
    drawPixelText(ctx, entries[i].label.slice(0, 12), lx + 11, ly, theme.textMuted, 7, theme.fontFamily);
    lx += Math.min(120, entries[i].label.slice(0, 12).length * 7 + 24);
  }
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

  const allVals = props.stacked
    ? labels.map((_, i) => series.reduce((sum, ser) => sum + Math.max(0, ser.values[i] ?? 0), 0))
    : series.flatMap((s) => s.values).filter((v) => Number.isFinite(v));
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
    const barW = Math.max(3, availBarW / (props.stacked ? 1 : series.length));

    if (props.stacked) {
      let stackTop = plotY + plotH;
      for (let s = 0; s < series.length; s++) {
        const bh = Math.round((Math.max(0, series[s].values[i] ?? 0) / maxVal) * plotH * t);
        stackTop -= bh;
        ctx.fillStyle = seriesColor(theme, series[s], s);
        ctx.fillRect(Math.round(gx + padGroup), stackTop, Math.max(2, Math.floor(barW - 2)), bh);
      }
    }
    for (let s = 0; s < (props.stacked ? 0 : series.length); s++) {
      const val = Math.max(0, series[s].values[i] ?? 0);
      const bh = Math.round((val / maxVal) * plotH * t);
      const bx = Math.round(gx + padGroup + s * barW);
      const by = Math.round(plotY + plotH - bh);
      const bw = Math.max(2, Math.floor(barW - 2));
      ctx.fillStyle = seriesColor(theme, series[s], s);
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

  if (series.length > 1) drawLegend(ctx, rect, series, theme);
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
    const color = seriesColor(theme, series[s], s);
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
    if (props.fill && pts.length > 1) {
      ctx.lineTo(pts[pts.length - 1].x, plotY + plotH);
      ctx.lineTo(pts[0].x, plotY + plotH);
      ctx.closePath();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = color;
      ctx.fill();
    }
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
  if (series.length > 1) drawLegend(ctx, rect, series, theme);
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
    const color = seriesColor(theme, series[s], s);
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

/** The colour of slice `index`, and the slices' total, for the share charts below. */
function shares(props: { slices: ChartSlice[] }, theme: ThemePalette) {
  const slices = (Array.isArray(props.slices) ? props.slices : []).map((s, i) => ({
    label: String(s.label ?? ''),
    value: Math.max(0, Number.isFinite(s.value) ? s.value : 0),
    color: theme.chartPalette[i % theme.chartPalette.length],
  }));
  return { slices, total: slices.reduce((sum, s) => sum + s.value, 0) };
}

/**
 * A pie drawn as a grid of square pixels, each coloured by the slice its angle falls in,
 * so it keeps the hard edges of the rest of the arcade.
 */
export function drawPieChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: PieChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  const { slices, total } = shares(props, theme);
  if (rect.w <= 24 || rect.h <= 24 || total <= 0) return;
  const t = clampAnim(animT);
  const legendH = 16;
  const radius = Math.max(16, Math.floor(Math.min(rect.w / 2 - 8, (rect.h - legendH - 8) / (props.semi ? 1 : 2))));
  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(props.semi ? rect.y + 4 + radius : rect.y + 4 + radius);
  const hole = props.donut ? radius * 0.55 : 0;
  const sweep = (props.semi ? Math.PI : Math.PI * 2) * t;
  const start = props.semi ? Math.PI : -Math.PI / 2;
  const px = 3;
  for (let dy = -radius; dy <= (props.semi ? 0 : radius); dy += px) {
    for (let dx = -radius; dx <= radius; dx += px) {
      const dist = Math.hypot(dx, dy);
      if (dist > radius || dist < hole) continue;
      let angle = Math.atan2(dy, dx) - start;
      while (angle < 0) angle += Math.PI * 2;
      const span = props.semi ? Math.PI : Math.PI * 2;
      if (angle > sweep) continue;
      let acc = 0;
      const at = (angle / span) * total;
      const slice = slices.find((s) => (acc += s.value) >= at) ?? slices[slices.length - 1];
      ctx.fillStyle = slice.color;
      ctx.fillRect(cx + dx, cy + dy, px, px);
    }
  }
  drawLegend(ctx, rect, slices.map((s) => ({ label: `${s.label} ${Math.round((s.value / total) * 100)}%`, color: s.color })), theme);
}

/** Concentric pixel rings, one per slice, each filled to its share of the largest. */
export function drawRadialChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: { slices: ChartSlice[] },
  theme: ThemePalette,
  animT = 1,
): void {
  const { slices } = shares(props, theme);
  if (rect.w <= 24 || rect.h <= 24 || slices.length === 0) return;
  const t = clampAnim(animT);
  const max = Math.max(1, ...slices.map((s) => s.value));
  const outer = Math.max(20, Math.floor(Math.min(rect.w / 2 - 8, (rect.h - 24) / 2)));
  const cx = Math.round(rect.x + rect.w / 2);
  const cy = Math.round(rect.y + 4 + outer);
  const ring = Math.max(4, Math.floor((outer * 0.8) / slices.length));
  const px = 3;
  for (let dy = -outer; dy <= outer; dy += px) {
    for (let dx = -outer; dx <= outer; dx += px) {
      const dist = Math.hypot(dx, dy);
      const index = Math.floor((outer - dist) / ring);
      if (dist > outer || index < 0 || index >= slices.length || (outer - dist) % ring > ring - 2) continue;
      let angle = Math.atan2(dy, dx) + Math.PI / 2;
      if (angle < 0) angle += Math.PI * 2;
      const filled = angle <= (slices[index].value / max) * Math.PI * 2 * t;
      ctx.fillStyle = filled ? slices[index].color : theme.panelBgAlt;
      ctx.fillRect(cx + dx, cy + dy, px, px);
    }
  }
  drawLegend(ctx, rect, slices, theme);
}

/** One bar split into each slice's share of the whole. */
export function drawStackedBar(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: { slices: ChartSlice[] },
  theme: ThemePalette,
  animT = 1,
): void {
  const { slices, total } = shares(props, theme);
  if (rect.w <= 24 || total <= 0) return;
  const t = clampAnim(animT);
  const barY = rect.y + 4;
  const barW = rect.w - 4;
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(rect.x, barY, rect.w, 22);
  // Each segment ends at its rounded running total, so rounding never pushes the bar past its frame.
  let start = 0;
  let runningTotal = 0;
  for (const s of slices) {
    runningTotal += s.value;
    const end = Math.round((runningTotal / total) * barW * t);
    ctx.fillStyle = s.color;
    ctx.fillRect(rect.x + 2 + start, barY + 2, Math.max(0, end - start - 1), 18);
    start = end;
  }
  drawLegend(ctx, rect, slices, theme);
}

/** Bars running left to right, one group per label. */
export function drawHorizontalBarChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: BarChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  const labels = safeLabels(props.labels);
  const series = safeSeries(props.series);
  if (rect.w <= 40 || labels.length === 0 || series.length === 0) return;
  const t = clampAnim(animT);
  const totals = labels.map((_, i) =>
    props.stacked
      ? series.reduce((sum, s) => sum + Math.max(0, s.values[i] ?? 0), 0)
      : Math.max(0, ...series.map((s) => s.values[i] ?? 0)),
  );
  const max = Math.max(1, ...totals);
  const labelW = Math.min(90, Math.round(rect.w * 0.3));
  const plotX = rect.x + labelW;
  // Room after the longest bar for its total, at about 8px a character in the 7px pixel font.
  const valueW = Math.max(28, ...totals.map((v) => String(Math.round(v)).length * 8 + 6));
  const plotW = rect.w - labelW - valueW;
  const legendH = series.length > 1 ? 16 : 0;
  const groupH = Math.max(10, Math.floor((rect.h - 8 - legendH) / labels.length));
  const barH = Math.max(3, Math.floor((groupH - 4) / (props.stacked ? 1 : series.length)));
  for (let i = 0; i < labels.length; i++) {
    const gy = rect.y + 4 + i * groupH;
    drawPixelText(ctx, labels[i].slice(0, 12), rect.x, gy + Math.max(0, groupH / 2 - 6), theme.textMuted, 8, theme.fontFamily);
    let stackX = plotX;
    for (let s = 0; s < series.length; s++) {
      const w = Math.round((Math.max(0, series[s].values[i] ?? 0) / max) * plotW * t);
      const by = props.stacked ? gy : gy + s * barH;
      ctx.fillStyle = seriesColor(theme, series[s], s);
      ctx.fillRect(props.stacked ? stackX : plotX, by, w, barH - 1);
      if (props.stacked) stackX += w;
    }
    drawPixelText(ctx, String(Math.round(totals[i])), plotX + Math.round((totals[i] / max) * plotW * t) + 4, gy + Math.max(0, groupH / 2 - 6), theme.text, 7, theme.fontFamily);
  }
  if (series.length > 1) drawLegend(ctx, rect, series, theme);
}

/** Each dataset's points as square pixels on a framed plot. */
/** Side of a scatter point in pixels, also the gap kept between points and the axes. */
const SCATTER_DOT = 8;

export function drawScatterChart(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: ScatterChartProps,
  theme: ThemePalette,
  animT = 1,
): void {
  const datasets = Array.isArray(props.datasets) ? props.datasets : [];
  const points = datasets.flatMap((d) => d.points).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  if (rect.w <= 40 || rect.h <= 40 || points.length === 0) return;
  const t = clampAnim(animT);
  const minX = Math.min(...points.map((p) => p.x));
  const maxX = Math.max(minX + 1, ...points.map((p) => p.x));
  const minY = Math.min(...points.map((p) => p.y));
  const maxY = Math.max(minY + 1, ...points.map((p) => p.y));
  const plot = { x: rect.x + 14, y: rect.y + 6, w: rect.w - 22, h: rect.h - 44 };
  ctx.fillStyle = theme.borderInner;
  ctx.fillRect(plot.x, plot.y + plot.h, plot.w, 2);
  ctx.fillRect(plot.x - 2, plot.y, 2, plot.h + 2);
  datasets.forEach((d, s) => {
    ctx.fillStyle = theme.chartPalette[s % theme.chartPalette.length];
    const shown = Math.ceil(d.points.length * t);
    for (const p of d.points.slice(0, shown)) {
      const x = plot.x + SCATTER_DOT + Math.round(((p.x - minX) / (maxX - minX)) * (plot.w - SCATTER_DOT * 3));
      const y = plot.y + plot.h - SCATTER_DOT * 2 - Math.round(((p.y - minY) / (maxY - minY)) * (plot.h - SCATTER_DOT * 3));
      ctx.fillRect(x, y, SCATTER_DOT, SCATTER_DOT);
    }
  });
  if (props.xLabel) {
    drawPixelText(ctx, props.xLabel, plot.x + plot.w, plot.y + plot.h + 5, theme.textMuted, 7, theme.fontFamily, 'right');
  }
  if (props.yLabel) drawPixelText(ctx, props.yLabel, plot.x + 2, plot.y, theme.textMuted, 7, theme.fontFamily);
  drawLegend(ctx, rect, datasets, theme);
}
