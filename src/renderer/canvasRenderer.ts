import {
  createStreamingParser,
  isElementNode,
  type ActionEvent,
  type OpenUIError,
  type ParseResult,
  type StreamParser,
} from '@openuidev/lang-core';
import {
  drawChamberRack,
  drawCoinFlip,
  drawDiceTray,
  drawSkullTrack,
  drawSlotBoard,
  drawTarotHand,
} from './fateDraw.ts';
import {
  drawCRTScanlines,
  drawFittedPixelText,
  drawNineSliceFrame,
  drawPixelScrollbar,
  drawPixelText,
  resolveTone,
  type ToneName,
} from './pixelDraw.ts';
import {
  drawBarChart,
  drawGauge,
  drawLineChart,
  drawProgressBar,
  drawRadarChart,
} from './charts.ts';
import { layoutTree, type LayoutNode } from './layout.ts';
import { arcadeJSONSchema } from './spec.ts';
import { getTheme } from './themes.ts';
import type {
  BarChartProps,
  CanvasRendererOptions,
  ChamberRackProps,
  CoinFlipProps,
  DiceTrayProps,
  GaugeProps,
  HitBox,
  LineChartProps,
  ProgressBarProps,
  RadarChartProps,
  Rect,
  RendererInputState,
  SkullTrackProps,
  SlotBoardProps,
  TarotHandProps,
  ThemeId,
  ThemePalette,
} from './types.ts';

export interface ChartDrawHooks {
  drawProgressBar: (
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    props: ProgressBarProps,
    theme: ThemePalette,
    animT?: number,
  ) => void;
  drawGauge: (
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    props: GaugeProps,
    theme: ThemePalette,
    animT?: number,
  ) => void;
  drawBarChart: (
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    props: BarChartProps,
    theme: ThemePalette,
    animT?: number,
  ) => void;
  drawLineChart: (
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    props: LineChartProps,
    theme: ThemePalette,
    animT?: number,
  ) => void;
  drawRadarChart: (
    ctx: CanvasRenderingContext2D,
    rect: Rect,
    props: RadarChartProps,
    theme: ThemePalette,
    animT?: number,
  ) => void;
}

const defaultChartHooks: ChartDrawHooks = {
  drawProgressBar,
  drawGauge,
  drawBarChart,
  drawLineChart,
  drawRadarChart,
};

function asString(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}

function asNumber(v: unknown, fallback = 0): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

function asArray<T = unknown>(v: unknown): T[] {
  return Array.isArray(v) ? (v as T[]) : [];
}

function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export class OpenUICanvasRenderer {
  private parser: StreamParser;
  private sourceText = '';
  private isComplete = false;
  private parseResult: ParseResult | null = null;
  private theme: ThemePalette;
  private crtEnabled: boolean;
  private options: CanvasRendererOptions;
  private charts: ChartDrawHooks;

  private hitBoxes: HitBox[] = [];
  private draggingSlider: HitBox | null = null;
  private loadingMessage = 'AWAITING ENCOUNTER UI...';
  private lastStreamAt = 0;
  private lastRenderNowMs = 0;
  private lastViewport: Rect = { x: 0, y: 0, w: 640, h: 480 };
  private gamepadPrevButtons: boolean[] = [];
  private lastGamepadNavAt = 0;

  readonly inputState: RendererInputState = {
    focusedId: null,
    hoveredId: null,
    activeInputId: null,
    scrollOffset: 0,
    maxScroll: 0,
    tabs: {},
    accordions: {},
    toggles: {},
    sliders: {},
    selects: {},
    inputs: {},
    choices: {},
  };

  constructor(options: CanvasRendererOptions = {}, charts: ChartDrawHooks = defaultChartHooks) {
    this.options = options;
    this.charts = charts;
    this.theme = getTheme(options.theme ?? 'rpg16');
    this.crtEnabled = options.crt ?? true;
    this.parser = createStreamingParser(arcadeJSONSchema, 'Stack');
  }

  setChartHooks(hooks: ChartDrawHooks): void {
    this.charts = hooks;
  }

  setTheme(themeId: ThemeId): void {
    this.theme = getTheme(themeId);
  }

  getTheme(): ThemePalette {
    return this.theme;
  }

  setCRT(enabled: boolean): void {
    this.crtEnabled = enabled;
  }

  setLoadingMessage(msg: string): void {
    this.loadingMessage = msg;
  }

  isCRT(): boolean {
    return this.crtEnabled;
  }

  reset(): void {
    this.sourceText = '';
    this.isComplete = false;
    this.parseResult = null;
    this.hitBoxes = [];
    this.inputState.scrollOffset = 0;
    this.inputState.maxScroll = 0;
    this.inputState.focusedId = null;
    this.inputState.hoveredId = null;
    this.inputState.activeInputId = null;
    this.draggingSlider = null;
    this.loadingMessage = 'AWAITING ENCOUNTER UI...';
    this.options.onActiveInputChange?.(null);
    this.parser = createStreamingParser(arcadeJSONSchema, 'Stack');
    this.options.onParseResult?.(null);
  }

  setSource(lang: string, complete = true): ParseResult {
    const prevLen = this.sourceText.length;
    this.sourceText = lang;
    this.isComplete = complete;
    this.parseResult = this.parser.set(lang, complete);
    if (lang.length > prevLen && !complete) {
      this.lastStreamAt = performance.now();
      this.options.onAudioEvent?.('blip');
    } else if (prevLen === 0) {
      this.lastStreamAt = performance.now();
    }
    this.emitParserCallbacks();
    return this.parseResult;
  }

  /** Replace parsed OpenUI tree without resetting scrollOffset, tabs, inputs, or showing loading flicker. */
  updateSourceInPlace(lang: string): ParseResult {
    const nextParser = createStreamingParser(arcadeJSONSchema, 'Stack');
    this.parser = nextParser;
    this.sourceText = lang;
    this.isComplete = true;
    this.parseResult = nextParser.set(lang, true);
    this.emitParserCallbacks();
    return this.parseResult;
  }

  appendChunk(chunk: string, complete = false): ParseResult {
    this.sourceText += chunk;
    this.isComplete = complete;
    this.parseResult = this.parser.push(chunk, complete);
    this.lastStreamAt = performance.now();
    if (chunk.length > 0) {
      this.options.onAudioEvent?.('blip');
    }
    this.emitParserCallbacks();
    return this.parseResult;
  }

  getSource(): string {
    return this.sourceText;
  }

  getParseResult(): ParseResult | null {
    return this.parseResult;
  }

  getHitBoxes(): HitBox[] {
    return this.hitBoxes;
  }

  private emitParserCallbacks(): void {
    if (!this.parseResult) return;
    this.options.onParseResult?.(this.parseResult);
    if (this.options.onError) {
      const errs: OpenUIError[] = this.parseResult.meta.errors.map((e) => ({
        source: 'parser',
        code: e.code,
        message: e.message,
        statementId: e.statementId,
        component: e.component,
        path: e.path,
        severity: e.severity,
      }));
      this.options.onError(errs);
    }
  }

  getFormValues(): Record<string, unknown> {
    return {
      toggles: { ...this.inputState.toggles },
      sliders: { ...this.inputState.sliders },
      selects: { ...this.inputState.selects },
      inputs: { ...this.inputState.inputs },
      choices: { ...this.inputState.choices },
    };
  }

  render(ctx: CanvasRenderingContext2D, viewport: Rect, nowMs = performance.now()): void {
    this.lastViewport = viewport;
    this.lastRenderNowMs = nowMs;
    const pad = 16;
    const innerX = viewport.x + pad;
    const innerY = viewport.y + pad;
    const innerW = Math.max(120, viewport.w - pad * 2 - 12);

    // Outer backdrop
    drawNineSliceFrame(ctx, viewport, this.theme, {
      bg: this.theme.bg,
      shadow: false,
      borderWidth: 2,
    });

    const rootEl = this.parseResult?.root ?? null;
    if (!rootEl) {
      const dots = '.'.repeat((Math.floor(nowMs / 300) % 3) + 1);
      const label = this.sourceText ? `STREAMING OPENUI LANG${dots}` : `${this.loadingMessage.replace(/\.+$/, '')}${dots}`;
      drawPixelText(
        ctx,
        label,
        viewport.x + viewport.w / 2,
        viewport.y + viewport.h / 2 - 8,
        this.theme.textMuted,
        10,
        this.theme.fontFamily,
        'center',
      );
      if (this.crtEnabled) {
        drawCRTScanlines(ctx, viewport, this.theme.scanlineAlpha);
      }
      return;
    }

    const layout = layoutTree(rootEl, innerW, this.theme, this.inputState, ctx);
    const viewH = Math.max(40, viewport.h - pad * 2);
    this.inputState.maxScroll = Math.max(0, layout.totalHeight - viewH);
    this.inputState.scrollOffset = Math.min(this.inputState.scrollOffset, this.inputState.maxScroll);

    const animElapsed = Math.max(0, nowMs - this.lastStreamAt);
    const animT = Math.min(1, 0.25 + animElapsed / 420);

    const nextHitBoxes: HitBox[] = [];

    ctx.save();
    ctx.beginPath();
    ctx.rect(viewport.x + 4, viewport.y + 4, viewport.w - 8, viewport.h - 8);
    ctx.clip();

    if (layout.root) {
      this.drawLayoutNode(
        ctx,
        layout.root,
        innerX,
        innerY - this.inputState.scrollOffset,
        animT,
        nextHitBoxes,
      );
    }

    ctx.restore();
    this.hitBoxes = nextHitBoxes;

    // Ensure focusedId stays valid if hitboxes changed
    if (this.inputState.focusedId && !nextHitBoxes.some((b) => b.id === this.inputState.focusedId)) {
      this.inputState.focusedId = nextHitBoxes[0]?.id ?? null;
    }

    drawPixelScrollbar(ctx, viewport, this.inputState.scrollOffset, this.inputState.maxScroll, this.theme);

    if (!this.isComplete && this.sourceText.length > 0) {
      const pulse = Math.floor(nowMs / 260) % 2 === 0;
      if (pulse) {
        drawPixelText(
          ctx,
          'STREAMING',
          viewport.x + viewport.w - 18,
          viewport.y + 10,
          this.theme.info,
          8,
          this.theme.fontFamily,
          'right',
        );
      }
    }

    if (this.crtEnabled) {
      drawCRTScanlines(ctx, viewport, this.theme.scanlineAlpha);
    }
  }

  private drawLayoutNode(
    ctx: CanvasRenderingContext2D,
    node: LayoutNode,
    originX: number,
    originY: number,
    animT: number,
    hitBoxes: HitBox[],
  ): void {
    const el = node.element;
    const props = el.props ?? {};
    const rect: Rect = {
      x: Math.round(originX + node.rect.x),
      y: Math.round(originY + node.rect.y),
      w: Math.round(node.rect.w),
      h: Math.round(node.rect.h),
    };

    // Cull completely off-screen leaf nodes when scrolled, except containers that clip children
    const vpBottom = this.lastViewport.y + this.lastViewport.h;
    const vpTop = this.lastViewport.y;
    const offScreen = rect.y + rect.h < vpTop - 20 || rect.y > vpBottom + 20;

    try {
      switch (el.typeName) {
      case 'Stack':
      case 'Row':
      case 'Buttons': {
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes);
        }
        return;
      }

      case 'Card': {
        drawNineSliceFrame(ctx, rect, this.theme, { bg: this.theme.panelBg });
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes);
        }
        return;
      }

      case 'CardHeader': {
        if (offScreen) return;
        const lines = node.wrappedLines ?? [asString(props.title)];
        let cy = rect.y;
        for (const line of lines) {
          drawPixelText(ctx, line, rect.x, cy, this.theme.accent, 12, this.theme.fontFamily);
          cy += 18;
        }
        const badge = asString(props.badge, '');
        if (badge) {
          const bw = Math.min(Math.round(rect.w * 0.42), Math.max(52, badge.length * 8 + 14));
          ctx.fillStyle = this.theme.accent;
          ctx.fillRect(rect.x + rect.w - bw, rect.y, bw, 18);
          drawFittedPixelText(
            ctx,
            badge,
            rect.x + rect.w - bw / 2,
            rect.y + 5,
            bw - 8,
            this.theme.accentText,
            8,
            6,
            this.theme.fontFamily,
            'center',
          );
        }
        const subLines = (node.extra?.subLines as string[] | undefined) ?? [];
        for (const sline of subLines) {
          drawPixelText(ctx, sline, rect.x, cy + 2, this.theme.textMuted, 9, this.theme.fontFamily);
          cy += 14;
        }
        ctx.fillStyle = this.theme.panelBgAlt;
        ctx.fillRect(rect.x, rect.y + rect.h - 2, rect.w, 2);
        return;
      }

      case 'TextContent': {
        if (offScreen) return;
        const variant = asString(props.variant, 'body');
        const fontSize =
          variant === 'title' ? 14 : variant === 'subtitle' ? 11 : variant === 'muted' || variant === 'code' ? 9 : 10;
        const color =
          variant === 'title'
            ? this.theme.accent
            : variant === 'muted'
              ? this.theme.textMuted
              : variant === 'code'
                ? this.theme.info
                : this.theme.text;
        const lines = node.wrappedLines ?? [asString(props.text)];
        const lh = fontSize + 6;
        for (let i = 0; i < lines.length; i++) {
          drawPixelText(ctx, lines[i], rect.x, rect.y + i * lh, color, fontSize, this.theme.fontFamily);
        }
        return;
      }

      case 'Badge':
      case 'Tag': {
        if (offScreen) return;
        const label = asString(props.label, '');
        const toneColor = resolveTone(this.theme, props.tone as ToneName | undefined);
        ctx.fillStyle = el.typeName === 'Badge' ? toneColor : this.theme.panelBgAlt;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        if (el.typeName === 'Tag') {
          ctx.strokeStyle = toneColor;
          ctx.lineWidth = 2;
          ctx.strokeRect(rect.x + 1, rect.y + 1, rect.w - 2, rect.h - 2);
        }
        drawFittedPixelText(
          ctx,
          label,
          rect.x + rect.w / 2,
          rect.y + 6,
          Math.max(24, rect.w - 10),
          el.typeName === 'Badge' ? this.theme.accentText : toneColor,
          9,
          6,
          this.theme.fontFamily,
          'center',
        );
        return;
      }

      case 'Divider': {
        if (offScreen) return;
        const midY = Math.round(rect.y + rect.h / 2);
        ctx.fillStyle = this.theme.borderInner;
        ctx.fillRect(rect.x, midY, rect.w, 2);
        const label = asString(props.label, '');
        if (label) {
          const tw = Math.min(rect.w - 20, label.length * 8 + 16);
          ctx.fillStyle = this.theme.panelBg;
          ctx.fillRect(rect.x + rect.w / 2 - tw / 2, rect.y + 1, tw, rect.h - 2);
          drawPixelText(ctx, label, rect.x + rect.w / 2, rect.y + 3, this.theme.textMuted, 8, this.theme.fontFamily, 'center');
        }
        return;
      }

      case 'Callout': {
        if (offScreen) return;
        const toneColor = resolveTone(this.theme, props.tone as ToneName | undefined);
        ctx.fillStyle = this.theme.panelBgAlt;
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        ctx.fillStyle = toneColor;
        ctx.fillRect(rect.x, rect.y, 4, rect.h);
        ctx.strokeStyle = toneColor;
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
        drawPixelText(ctx, asString(props.title, 'NOTICE'), rect.x + 12, rect.y + 7, toneColor, 10, this.theme.fontFamily);
        const lines = node.wrappedLines ?? [];
        for (let i = 0; i < lines.length; i++) {
          drawPixelText(ctx, lines[i], rect.x + 12, rect.y + 24 + i * 15, this.theme.text, 9, this.theme.fontFamily);
        }
        return;
      }

      case 'StatCard': {
        if (offScreen) return;
        const toneColor = resolveTone(this.theme, props.tone as ToneName | undefined);
        drawNineSliceFrame(ctx, rect, this.theme, {
          bg: this.theme.panelBgAlt,
          borderColor: toneColor,
          shadow: false,
          borderWidth: 1,
        });
        const maxInner = Math.max(28, rect.w - 16);
        drawFittedPixelText(ctx, asString(props.label, ''), rect.x + 8, rect.y + 7, maxInner, this.theme.textMuted, 8, 6, this.theme.fontFamily);
        drawFittedPixelText(ctx, asString(props.value, ''), rect.x + 8, rect.y + 22, maxInner, toneColor, 12, 7, this.theme.fontFamily);
        const delta = asString(props.delta, '');
        if (delta) {
          drawFittedPixelText(ctx, delta, rect.x + 8, rect.y + 44, maxInner, this.theme.text, 8, 6, this.theme.fontFamily);
        }
        return;
      }

      case 'ProgressBar': {
        if (offScreen) return;
        this.charts.drawProgressBar(
          ctx,
          rect,
          {
            label: props.label ? asString(props.label) : undefined,
            value: asNumber(props.value, 0),
            max: props.max !== undefined ? asNumber(props.max, 100) : 100,
            segments: props.segments !== undefined ? asNumber(props.segments, 10) : 10,
            tone: props.tone as ToneName | undefined,
            showValue: props.showValue !== false,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'Gauge': {
        if (offScreen) return;
        this.charts.drawGauge(
          ctx,
          rect,
          {
            label: asString(props.label, 'GAUGE'),
            value: asNumber(props.value, 0),
            min: props.min !== undefined ? asNumber(props.min, 0) : 0,
            max: props.max !== undefined ? asNumber(props.max, 100) : 100,
            unit: props.unit ? asString(props.unit) : '%',
            tone: props.tone as ToneName | undefined,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'BarChart': {
        if (offScreen) return;
        this.charts.drawBarChart(
          ctx,
          rect,
          {
            title: props.title ? asString(props.title) : undefined,
            labels: asArray<string>(props.labels).map((l) => asString(l)),
            series: asArray<BarChartProps['series'][number]>(props.series),
            maxValue: props.maxValue !== undefined ? asNumber(props.maxValue) : undefined,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'LineChart': {
        if (offScreen) return;
        this.charts.drawLineChart(
          ctx,
          rect,
          {
            title: props.title ? asString(props.title) : undefined,
            labels: asArray<string>(props.labels).map((l) => asString(l)),
            series: asArray<LineChartProps['series'][number]>(props.series),
            minValue: props.minValue !== undefined ? asNumber(props.minValue) : undefined,
            maxValue: props.maxValue !== undefined ? asNumber(props.maxValue) : undefined,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'RadarChart': {
        if (offScreen) return;
        this.charts.drawRadarChart(
          ctx,
          rect,
          {
            title: props.title ? asString(props.title) : undefined,
            axes: asArray<string>(props.axes).map((a) => asString(a)),
            series: asArray<RadarChartProps['series'][number]>(props.series),
            maxValue: props.maxValue !== undefined ? asNumber(props.maxValue) : undefined,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'Table': {
        if (offScreen) return;
        const cols = asArray<{ key?: string; label?: string; align?: 'left' | 'right' }>(props.columns);
        const rows = asArray<Record<string, unknown>>(props.rows);
        const caption = asString(props.caption, '');
        let cy = rect.y;
        if (caption) {
          drawPixelText(ctx, caption, rect.x, cy + 2, this.theme.accent, 9, this.theme.fontFamily);
          cy += 20;
        }
        ctx.fillStyle = this.theme.panelBgAlt;
        ctx.fillRect(rect.x, cy, rect.w, 24);
        ctx.strokeStyle = this.theme.borderInner;
        ctx.lineWidth = 1;
        ctx.strokeRect(rect.x, cy, rect.w, 24 + Math.max(1, rows.length) * 22);
        const rightCount = cols.filter((c) => c.align === 'right').length;
        const leftCount = Math.max(0, cols.length - rightCount);
        const rightW = rightCount > 0 ? Math.min(Math.round(rect.w * 0.24), 76) : 0;
        const leftTotal = Math.max(40, rect.w - rightW * rightCount);
        const leftW = leftCount > 0 ? leftTotal / leftCount : rect.w;
        const colWidths = cols.map((c) => (c.align === 'right' ? rightW : leftW));
        const colStarts: number[] = [];
        let accX = rect.x;
        for (const cw of colWidths) {
          colStarts.push(accX);
          accX += cw;
        }

        for (let c = 0; c < cols.length; c++) {
          const cw = colWidths[c];
          const cx = colStarts[c];
          const align = cols[c].align === 'right' ? 'right' : 'left';
          const tx = align === 'right' ? cx + cw - 6 : cx + 6;
          drawFittedPixelText(
            ctx,
            asString(cols[c].label),
            tx,
            cy + 7,
            Math.max(20, cw - 12),
            this.theme.accent,
            8,
            6,
            this.theme.fontFamily,
            align,
          );
        }
        cy += 24;
        for (let r = 0; r < rows.length; r++) {
          if (r % 2 === 1) {
            ctx.fillStyle = 'rgba(255,255,255,0.03)';
            ctx.fillRect(rect.x + 1, cy, rect.w - 2, 22);
          }
          for (let c = 0; c < cols.length; c++) {
            const cw = colWidths[c];
            const cx = colStarts[c];
            const key = asString(cols[c].key);
            const rowObj = rows[r] ?? {};
            const rawCell = rowObj[key] !== undefined ? rowObj[key] : Object.values(rowObj)[c];
            const val = asString(rawCell, '-');
            const align = cols[c].align === 'right' ? 'right' : 'left';
            const tx = align === 'right' ? cx + cw - 6 : cx + 6;
            drawFittedPixelText(
              ctx,
              val,
              tx,
              cy + 6,
              Math.max(20, cw - 12),
              this.theme.text,
              8,
              6,
              this.theme.fontFamily,
              align,
            );
          }
          cy += 22;
        }
        return;
      }

      case 'Button': {
        const label = asString(props.label, 'ACTION');
        const variant = asString(props.variant, 'primary');
        const boxId = `btn:${node.id}`;
        const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
        const bg =
          variant === 'primary'
            ? this.theme.accent
            : variant === 'danger'
              ? this.theme.danger
              : variant === 'ghost'
                ? this.theme.panelBg
                : this.theme.panelBgAlt;
        const fg =
          variant === 'primary' || variant === 'danger'
            ? this.theme.accentText
            : variant === 'ghost'
              ? active
                ? this.theme.text
                : this.theme.textMuted
              : this.theme.text;
        const borderColor = active
          ? this.theme.borderHighlight
          : variant === 'ghost'
            ? this.theme.textMuted
            : this.theme.borderInner;
        drawNineSliceFrame(ctx, rect, this.theme, {
          bg,
          borderColor,
          highlighted: active,
          shadow: variant !== 'ghost',
          borderWidth: 2,
        });
        drawFittedPixelText(
          ctx,
          active ? `> ${label}` : label,
          rect.x + rect.w / 2,
          rect.y + 10,
          Math.max(40, rect.w - 16),
          fg,
          9,
          7,
          this.theme.fontFamily,
          'center',
        );
        hitBoxes.push({
          id: boxId,
          kind: 'button',
          rect,
          label,
          action: props.action,
        });
        return;
      }

      case 'Slider': {
        const name = asString(props.name, 'slider');
        const label = asString(props.label, name);
        const min = asNumber(props.min, 0);
        const max = Math.max(min + 1, asNumber(props.max, 100));
        const step = Math.max(0.01, asNumber(props.step, 1));
        const val = this.inputState.sliders[name] ?? asNumber(props.defaultValue, Math.round((min + max) / 2));
        this.inputState.sliders[name] = val;
        const boxId = `slider:${name}`;
        const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;

        drawPixelText(ctx, `${label}: ${val}`, rect.x, rect.y + 2, this.theme.text, 9, this.theme.fontFamily);
        const trackY = rect.y + 22;
        const trackH = 12;
        ctx.fillStyle = this.theme.borderOuter;
        ctx.fillRect(rect.x, trackY, rect.w, trackH);
        const ratio = Math.max(0, Math.min(1, (val - min) / (max - min)));
        ctx.fillStyle = active ? this.theme.borderHighlight : this.theme.accent;
        ctx.fillRect(rect.x + 2, trackY + 2, Math.round((rect.w - 4) * ratio), trackH - 4);
        const knobX = Math.round(rect.x + 2 + (rect.w - 14) * ratio);
        ctx.fillStyle = this.theme.text;
        ctx.fillRect(knobX, trackY - 3, 10, trackH + 6);

        hitBoxes.push({
          id: boxId,
          kind: 'slider',
          rect: { x: rect.x, y: trackY - 4, w: rect.w, h: trackH + 8 },
          label,
          meta: { name, min, max, step },
        });
        return;
      }

      case 'Toggle': {
        const name = asString(props.name, 'toggle');
        const label = asString(props.label, name);
        const checked = this.inputState.toggles[name] ?? Boolean(props.defaultChecked);
        this.inputState.toggles[name] = checked;
        const boxId = `toggle:${name}`;
        const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;

        drawNineSliceFrame(ctx, rect, this.theme, {
          bg: this.theme.panelBgAlt,
          highlighted: active,
          shadow: false,
          borderWidth: 1,
        });
        drawPixelText(ctx, label, rect.x + 10, rect.y + 11, this.theme.text, 9, this.theme.fontFamily);
        const pillW = 46;
        const pillX = rect.x + rect.w - pillW - 8;
        ctx.fillStyle = checked ? this.theme.success : this.theme.borderOuter;
        ctx.fillRect(pillX, rect.y + 7, pillW, 20);
        drawPixelText(
          ctx,
          checked ? 'ON' : 'OFF',
          pillX + pillW / 2,
          rect.y + 12,
          checked ? this.theme.accentText : this.theme.textMuted,
          8,
          this.theme.fontFamily,
          'center',
        );

        hitBoxes.push({ id: boxId, kind: 'toggle', rect, label, meta: { name } });
        return;
      }

      case 'Select': {
        const name = asString(props.name, 'select');
        const label = asString(props.label, name);
        const options = asArray<string>(props.options).map((o) => asString(o));
        const idx =
          options.length > 0
            ? (this.inputState.selects[name] ?? asNumber(props.defaultIndex, 0)) % options.length
            : 0;
        this.inputState.selects[name] = idx;
        const boxId = `select:${name}`;
        const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;

        drawNineSliceFrame(ctx, rect, this.theme, {
          bg: this.theme.panelBgAlt,
          highlighted: active,
          shadow: false,
          borderWidth: 1,
        });
        drawPixelText(ctx, label, rect.x + 10, rect.y + 11, this.theme.textMuted, 9, this.theme.fontFamily);
        drawPixelText(
          ctx,
          `◀ ${options[idx] ?? '-'} ▶`,
          rect.x + rect.w - 10,
          rect.y + 11,
          this.theme.accent,
          9,
          this.theme.fontFamily,
          'right',
        );

        hitBoxes.push({ id: boxId, kind: 'select', rect, label, meta: { name, count: options.length } });
        return;
      }

      case 'Input': {
        const name = asString(props.name, 'input');
        const label = asString(props.label, '');
        const placeholder = asString(props.placeholder, 'Type here...');
        const value = this.inputState.inputs[name] ?? asString(props.defaultValue, '');
        this.inputState.inputs[name] = value;
        const boxId = `input:${name}`;
        const isTyping = this.inputState.activeInputId === boxId;
        const active = isTyping || this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;

        let boxY = rect.y;
        let boxH = rect.h;
        if (label) {
          drawPixelText(ctx, label, rect.x, rect.y + 2, this.theme.text, 9, this.theme.fontFamily);
          boxY += 18;
          boxH -= 18;
        }
        const inputRect: Rect = { x: rect.x, y: boxY, w: rect.w, h: Math.max(28, boxH) };
        drawNineSliceFrame(ctx, inputRect, this.theme, {
          bg: '#090b16',
          borderColor: isTyping ? this.theme.info : active ? this.theme.borderHighlight : this.theme.borderInner,
          highlighted: active,
          shadow: false,
          borderWidth: 1,
        });
        const shown = value ? (isTyping ? `${value}_` : value) : isTyping ? '_' : placeholder;
        drawPixelText(
          ctx,
          shown.slice(-34),
          inputRect.x + 10,
          inputRect.y + 10,
          value || isTyping ? this.theme.text : this.theme.textMuted,
          9,
          this.theme.fontFamily,
        );
        hitBoxes.push({ id: boxId, kind: 'input', rect: inputRect, label: label || name, meta: { name } });
        return;
      }

      case 'ChoiceList': {
        const name = asString(props.name, 'choice');
        const opts = asArray<{ label?: string; value?: string; hint?: string }>(props.options);
        const selectedIdx = this.inputState.choices[name] ?? -1;
        let cy = rect.y;
        for (let i = 0; i < opts.length; i++) {
          const opt = opts[i];
          const itemRect: Rect = { x: rect.x, y: cy, w: rect.w, h: 40 };
          const boxId = `choice:${name}:${i}`;
          const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
          const selected = selectedIdx === i;
          drawNineSliceFrame(ctx, itemRect, this.theme, {
            bg: selected ? this.theme.panelBgAlt : this.theme.panelBg,
            borderColor: selected ? this.theme.success : active ? this.theme.borderHighlight : this.theme.borderInner,
            highlighted: active || selected,
            shadow: false,
            borderWidth: 1,
          });
          const lbl = asString(opt?.label, `Option ${i + 1}`);
          drawPixelText(
            ctx,
            `${selected ? '◆' : active ? '▶' : '◇'} ${lbl}`,
            itemRect.x + 10,
            itemRect.y + 8,
            selected ? this.theme.success : this.theme.text,
            9,
            this.theme.fontFamily,
          );
          if (opt?.hint) {
            drawPixelText(ctx, asString(opt.hint), itemRect.x + 26, itemRect.y + 23, this.theme.textMuted, 8, this.theme.fontFamily);
          }
          hitBoxes.push({
            id: boxId,
            kind: 'choice',
            rect: itemRect,
            label: lbl,
            action: props.action,
            meta: { name, index: i, value: asString(opt?.value, lbl) },
          });
          cy += 46;
        }
        return;
      }

      case 'Tabs': {
        const items = asArray<{ label?: string }>(props.items);
        const tabKey = asString(node.extra?.tabKey, 'tabs');
        const activeIdx = asNumber(node.extra?.activeIdx, 0);
        const tabW = items.length > 0 ? Math.floor(rect.w / items.length) : rect.w;
        for (let i = 0; i < items.length; i++) {
          const tRect: Rect = { x: rect.x + i * tabW, y: rect.y, w: tabW - 2, h: 28 };
          const isSelected = i === activeIdx;
          const boxId = `tab:${tabKey}:${i}`;
          const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
          drawNineSliceFrame(ctx, tRect, this.theme, {
            bg: isSelected ? this.theme.accent : this.theme.panelBgAlt,
            highlighted: active,
            shadow: false,
            borderWidth: 1,
          });
          const lbl = asString(items[i]?.label, `Tab ${i + 1}`);
          drawFittedPixelText(
            ctx,
            lbl,
            tRect.x + tRect.w / 2,
            tRect.y + 9,
            Math.max(20, tRect.w - 10),
            isSelected ? this.theme.accentText : this.theme.text,
            9,
            6,
            this.theme.fontFamily,
            'center',
          );
          hitBoxes.push({ id: boxId, kind: 'tab', rect: tRect, label: lbl, meta: { tabKey, index: i } });
        }
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes);
        }
        return;
      }

      case 'Accordion': {
        const itemRects =
          (node.extra?.itemRects as Array<{
            index: number;
            key: string;
            headerRect: Rect;
            open: boolean;
            title: string;
          }>) ?? [];
        for (const item of itemRects) {
          const hRect: Rect = {
            x: Math.round(originX + item.headerRect.x),
            y: Math.round(originY + item.headerRect.y),
            w: Math.round(item.headerRect.w),
            h: Math.round(item.headerRect.h),
          };
          const boxId = `acc:${item.key}`;
          const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
          drawNineSliceFrame(ctx, hRect, this.theme, {
            bg: this.theme.panelBgAlt,
            highlighted: active,
            shadow: false,
            borderWidth: 1,
          });
          drawPixelText(
            ctx,
            `${item.open ? '▼' : '▶'} ${item.title}`,
            hRect.x + 10,
            hRect.y + 8,
            this.theme.accent,
            9,
            this.theme.fontFamily,
          );
          hitBoxes.push({
            id: boxId,
            kind: 'accordion',
            rect: hRect,
            label: item.title,
            meta: { key: item.key, open: item.open },
          });
        }
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes);
        }
        return;
      }

      case 'TarotHand': {
        drawTarotHand(
          ctx,
          rect,
          props as unknown as TarotHandProps,
          this.theme,
          hitBoxes,
          this.inputState.hoveredId,
          this.inputState.focusedId,
          node.id,
        );
        return;
      }

      case 'DiceTray': {
        drawDiceTray(
          ctx,
          rect,
          props as unknown as DiceTrayProps,
          this.theme,
          hitBoxes,
          this.inputState.hoveredId,
          this.inputState.focusedId,
          node.id,
        );
        return;
      }

      case 'CoinFlip': {
        drawCoinFlip(
          ctx,
          rect,
          props as unknown as CoinFlipProps,
          this.theme,
          hitBoxes,
          this.inputState.hoveredId,
          this.inputState.focusedId,
          node.id,
          this.lastRenderNowMs,
        );
        return;
      }

      case 'SkullTrack': {
        drawSkullTrack(
          ctx,
          rect,
          props as unknown as SkullTrackProps,
          this.theme,
          hitBoxes,
          this.inputState.hoveredId,
          this.inputState.focusedId,
          node.id,
        );
        return;
      }

      case 'SlotBoard': {
        drawSlotBoard(
          ctx,
          rect,
          props as unknown as SlotBoardProps,
          this.theme,
          hitBoxes,
          this.inputState.hoveredId,
          this.inputState.focusedId,
          node.id,
        );
        return;
      }

      case 'ChamberRack': {
        drawChamberRack(
          ctx,
          rect,
          props as unknown as ChamberRackProps,
          this.theme,
        );
        return;
      }

      default: {
        if (offScreen) return;
        drawNineSliceFrame(ctx, rect, this.theme, { bg: this.theme.panelBgAlt, shadow: false, borderWidth: 1 });
        const lines = node.wrappedLines ?? [];
        for (let i = 0; i < lines.length; i++) {
          drawPixelText(ctx, lines[i], rect.x + 8, rect.y + 8 + i * 14, this.theme.textMuted, 9, this.theme.fontFamily);
        }
      }
      }
    } catch (err) {
      console.error('Node draw error:', el.typeName, err);
    }
  }

  hitTest(x: number, y: number): HitBox | null {
    return this.hitBoxes.find((b) => pointInRect(x, y, b.rect)) ?? null;
  }

  getActiveInputMeta(): { id: string; name: string; value: string } | null {
    if (!this.inputState.activeInputId) return null;
    const box = this.hitBoxes.find((b) => b.id === this.inputState.activeInputId);
    const name = asString(box?.meta?.name);
    if (!box || !name) return null;
    return {
      id: box.id,
      name,
      value: this.inputState.inputs[name] ?? '',
    };
  }

  setInputValue(name: string, value: string): void {
    this.inputState.inputs[name] = value;
  }

  blurActiveInput(): void {
    if (this.inputState.activeInputId !== null) {
      this.inputState.activeInputId = null;
      this.options.onActiveInputChange?.(null);
    }
  }

  beginSliderDrag(x: number, y: number): boolean {
    const hit = this.hitTest(x, y);
    if (!hit || hit.kind !== 'slider') return false;
    this.draggingSlider = hit;
    this.inputState.focusedId = hit.id;
    this.activateHitBox(hit, x);
    return true;
  }

  updateSliderDrag(x: number): boolean {
    const hit = this.draggingSlider;
    if (!hit) return false;
    const name = asString(hit.meta?.name);
    const min = asNumber(hit.meta?.min, 0);
    const max = Math.max(min + 1, asNumber(hit.meta?.max, 100));
    const step = Math.max(0.01, asNumber(hit.meta?.step, 1));
    if (hit.rect.w > 0) {
      const ratio = Math.max(0, Math.min(1, (x - hit.rect.x) / hit.rect.w));
      const raw = min + ratio * (max - min);
      this.inputState.sliders[name] = Math.round(raw / step) * step;
    }
    return true;
  }

  endSliderDrag(): void {
    this.draggingSlider = null;
  }

  handlePointerMove(x: number, y: number): boolean {
    const hit = this.hitTest(x, y);
    const nextHover = hit?.id ?? null;
    if (nextHover !== this.inputState.hoveredId) {
      this.inputState.hoveredId = nextHover;
      if (nextHover) {
        this.inputState.focusedId = nextHover;
        this.options.onAudioEvent?.('hover');
      }
      return true;
    }
    return false;
  }

  handlePointerDown(x: number, y: number): boolean {
    const hit = this.hitTest(x, y);
    if (!hit) {
      this.blurActiveInput();
      return false;
    }
    this.inputState.focusedId = hit.id;
    this.activateHitBox(hit, x);
    return true;
  }

  scrollBy(deltaY: number): boolean {
    if (this.inputState.maxScroll <= 0) return false;
    const prev = this.inputState.scrollOffset;
    this.inputState.scrollOffset = Math.max(
      0,
      Math.min(this.inputState.maxScroll, this.inputState.scrollOffset + deltaY),
    );
    return this.inputState.scrollOffset !== prev;
  }

  handleWheel(deltaY: number): boolean {
    return this.scrollBy(deltaY * 0.65);
  }

  handleKeyDown(key: string): boolean {
    if (this.inputState.activeInputId) {
      const box = this.hitBoxes.find((b) => b.id === this.inputState.activeInputId);
      const name = asString(box?.meta?.name);
      if (key === 'Escape' || key === 'Enter') {
        this.blurActiveInput();
        this.options.onAudioEvent?.('confirm');
        return true;
      }
      if (key === 'Backspace' && name) {
        this.inputState.inputs[name] = (this.inputState.inputs[name] ?? '').slice(0, -1);
        return true;
      }
      if (key.length === 1 && name) {
        this.inputState.inputs[name] = (this.inputState.inputs[name] ?? '') + key;
        this.options.onAudioEvent?.('hover');
        return true;
      }
    }

    if (this.hitBoxes.length === 0) return false;

    if (key === 'Tab' || key === 'ArrowDown' || key === 'ArrowRight') {
      const idx = this.hitBoxes.findIndex((b) => b.id === this.inputState.focusedId);
      const next = (idx + 1) % this.hitBoxes.length;
      this.inputState.focusedId = this.hitBoxes[next].id;
      this.options.onAudioEvent?.('hover');
      return true;
    }
    if (key === 'ArrowUp' || key === 'ArrowLeft') {
      const idx = this.hitBoxes.findIndex((b) => b.id === this.inputState.focusedId);
      const next = idx <= 0 ? this.hitBoxes.length - 1 : idx - 1;
      this.inputState.focusedId = this.hitBoxes[next].id;
      this.options.onAudioEvent?.('hover');
      return true;
    }
    if (key === 'Enter' || key === ' ') {
      const focused = this.hitBoxes.find((b) => b.id === this.inputState.focusedId) ?? this.hitBoxes[0];
      if (focused) {
        this.activateHitBox(focused);
        return true;
      }
    }
    return false;
  }

  pollGamepad(nowMs = performance.now()): void {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
    const pads = navigator.getGamepads();
    const pad = pads?.find((p) => p && p.connected);
    if (!pad || this.hitBoxes.length === 0) return;

    const up = Boolean(pad.buttons[12]?.pressed) || (pad.axes[1] ?? 0) < -0.5;
    const down = Boolean(pad.buttons[13]?.pressed) || (pad.axes[1] ?? 0) > 0.5;
    const aPressed = Boolean(pad.buttons[0]?.pressed);

    if (nowMs - this.lastGamepadNavAt > 180) {
      if (down) {
        this.handleKeyDown('ArrowDown');
        this.lastGamepadNavAt = nowMs;
      } else if (up) {
        this.handleKeyDown('ArrowUp');
        this.lastGamepadNavAt = nowMs;
      }
    }
    if (aPressed && !this.gamepadPrevButtons[0]) {
      this.handleKeyDown('Enter');
    }
    this.gamepadPrevButtons[0] = aPressed;
  }

  private activateHitBox(hit: HitBox, pointerX?: number): void {
    const prevInputId = this.inputState.activeInputId;
    this.inputState.activeInputId = hit.kind === 'input' ? hit.id : null;
    if (hit.kind === 'input') {
      const name = asString(hit.meta?.name);
      this.options.onActiveInputChange?.({
        id: hit.id,
        name,
        value: this.inputState.inputs[name] ?? '',
      });
    } else if (prevInputId !== null) {
      this.options.onActiveInputChange?.(null);
    }

    switch (hit.kind) {
      case 'tab': {
        const tabKey = asString(hit.meta?.tabKey);
        const index = asNumber(hit.meta?.index, 0);
        this.inputState.tabs[tabKey] = index;
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'accordion': {
        const key = asString(hit.meta?.key);
        const open = Boolean(hit.meta?.open);
        this.inputState.accordions[key] = !open;
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'toggle': {
        const name = asString(hit.meta?.name);
        this.inputState.toggles[name] = !this.inputState.toggles[name];
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'select': {
        const name = asString(hit.meta?.name);
        const count = Math.max(1, asNumber(hit.meta?.count, 1));
        this.inputState.selects[name] = ((this.inputState.selects[name] ?? 0) + 1) % count;
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'slider': {
        const name = asString(hit.meta?.name);
        const min = asNumber(hit.meta?.min, 0);
        const max = asNumber(hit.meta?.max, 100);
        const step = Math.max(0.01, asNumber(hit.meta?.step, 1));
        if (pointerX !== undefined && hit.rect.w > 0) {
          const ratio = Math.max(0, Math.min(1, (pointerX - hit.rect.x) / hit.rect.w));
          const raw = min + ratio * (max - min);
          this.inputState.sliders[name] = Math.round(raw / step) * step;
        } else {
          const cur = this.inputState.sliders[name] ?? min;
          this.inputState.sliders[name] = cur + step > max ? min : cur + step;
        }
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'input': {
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'choice': {
        const name = asString(hit.meta?.name);
        const index = asNumber(hit.meta?.index, 0);
        this.inputState.choices[name] = index;
        this.options.onAudioEvent?.('confirm');
        this.emitAction(hit.label, hit.action, {
          choiceName: name,
          choiceValue: hit.meta?.value,
        });
        return;
      }
      case 'button': {
        this.options.onAudioEvent?.('confirm');
        this.emitAction(hit.label, hit.action);
        return;
      }
      case 'tarot':
      case 'dice':
      case 'coin':
      case 'skull':
      case 'slot':
      case 'chamber': {
        this.options.onAudioEvent?.(hit.kind === 'dice' && hit.meta?.role === 'die' ? 'click' : 'confirm');
        this.emitAction(hit.label, hit.action);
        return;
      }
    }
  }

  private decodeASTLiteral(node: unknown): unknown {
    if (!node || typeof node !== 'object') return node;
    const n = node as Record<string, unknown>;
    switch (n.k) {
      case 'Str':
      case 'Num':
      case 'Bool':
        return n.v;
      case 'Null':
        return null;
      case 'Arr':
        return Array.isArray(n.els) ? n.els.map((el) => this.decodeASTLiteral(el)) : [];
      case 'Obj': {
        const out: Record<string, unknown> = {};
        if (Array.isArray(n.entries)) {
          for (const entry of n.entries) {
            if (Array.isArray(entry) && typeof entry[0] === 'string') {
              out[entry[0]] = this.decodeASTLiteral(entry[1]);
            }
          }
        }
        return out;
      }
      case 'StateRef': {
        const name = asString(n.n).replace(/^\$/, '');
        return this.inputState.inputs[name] ?? this.inputState.sliders[name] ?? this.inputState.toggles[name] ?? n.n;
      }
      default:
        return node;
    }
  }

  private emitAction(label: string, actionProp: unknown, extraParams?: Record<string, unknown>): void {
    const act = (actionProp && typeof actionProp === 'object' ? actionProp : {}) as Record<string, unknown>;
    let type = 'GameAction';
    let rawParams: Record<string, unknown> = {};

    if (act.k === 'Comp' && typeof act.name === 'string') {
      // Raw ASTNode produced by createStreamingParser for @GameAction(...) / @ToAssistant(...)
      type = act.name;
      if (act.mappedProps && typeof act.mappedProps === 'object') {
        for (const [k, v] of Object.entries(act.mappedProps as Record<string, unknown>)) {
          rawParams[k] = this.decodeASTLiteral(v);
        }
      } else if (Array.isArray(act.args)) {
        const vals = act.args.map((a) => this.decodeASTLiteral(a));
        if (vals[0] !== undefined) rawParams.verb = vals[0];
        if (vals[1] !== undefined) rawParams.target = vals[1];
        if (vals[2] !== undefined) rawParams.payload = vals[2];
      }
    } else if (Array.isArray(act.steps) && act.steps.length > 0) {
      // Evaluated ActionPlan shape
      const first = act.steps[0] as Record<string, unknown>;
      if (first.type === 'custom_action') {
        type = asString(first.name, 'GameAction');
        rawParams = first.params && typeof first.params === 'object' ? (first.params as Record<string, unknown>) : {};
      } else {
        type = asString(first.type, 'GameAction');
        rawParams = { ...first };
      }
    } else {
      type = asString(act.type, 'GameAction');
      rawParams =
        act.params && typeof act.params === 'object' ? (act.params as Record<string, unknown>) : {};
    }

    const event: ActionEvent = {
      type,
      params: { ...rawParams, ...extraParams },
      humanFriendlyMessage: label,
      formState: this.getFormValues(),
    };
    this.options.onAction?.(event);
  }
}

export { isElementNode };
