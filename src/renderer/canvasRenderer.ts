import {
  isElementNode,
  resolveStateField,
  type ActionPlan,
  type ElementNode,
  type Library,
  type ParseResult,
} from '@openuidev/lang-core';
import {
  createRendererRuntime,
  type RendererRuntime,
  type RendererView,
} from '@openuidev/lang-core/runtime';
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
  wrapPixelText,
  type ToneName,
} from './pixelDraw.ts';
import {
  drawBarChart,
  drawGauge,
  drawHorizontalBarChart,
  drawLineChart,
  drawPieChart,
  drawProgressBar,
  drawRadarChart,
  drawRadialChart,
  drawScatterChart,
  drawStackedBar,
} from './charts.ts';
import { layoutTree, type LayoutNode } from './layout.ts';
import { arcadeLibrary } from './spec.ts';
import { standardLibrary, translateStandard } from './standard/index.ts';
import { getTheme } from './themes.ts';
import type {
  BarChartProps,
  CanvasRendererOptions,
  ChamberRackProps,
  ChartSlice,
  CoinFlipProps,
  ControlBinding,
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

/** A value moved onto the slider's steps, counted from min, kept within [min, max] and free of float noise. */
function snapToStep(value: number, min: number, max: number, step: number): number {
  const lastStep = Math.floor((max - min) / step + 1e-9);
  const steps = Math.max(0, Math.min(lastStep, Math.round((value - min) / step)));
  const decimals = Math.max(decimalPlaces(step), decimalPlaces(min));
  return Number((min + steps * step).toFixed(decimals));
}

function decimalPlaces(n: number): number {
  const fraction = String(n).split('.')[1];
  return fraction ? fraction.length : 0;
}

/** The stepped slider value under a pointer at x. */
function sliderValueAt(hit: HitBox, x: number): number {
  const min = asNumber(hit.meta?.min, 0);
  const max = Math.max(min + 1, asNumber(hit.meta?.max, 100));
  const step = Math.max(0.01, asNumber(hit.meta?.step, 1));
  const ratio = Math.max(0, Math.min(1, (x - hit.rect.x) / hit.rect.w));
  return snapToStep(min + ratio * (max - min), min, max, step);
}

/**
 * The selected values of a chips, option-card or radio control, read the way react-ui's
 * normalizeSelection reads them: a single control keeps the first string, a multiple one keeps
 * every string, and an empty string selects nothing.
 */
function selectedValues(multiple: boolean, value: unknown): string[] {
  const strings = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && v !== '');
  return multiple ? strings : strings.slice(0, 1);
}

function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

/** A drawn Input: its field is resolved on use, so it always reads the runtime's current value. */
interface CanvasInput {
  name: string;
  defaultText: string;
  field: () => { value: unknown; write: (text: string) => void };
}

function inputText(input: CanvasInput): string {
  return asString(input.field().value, input.defaultText);
}

/** Adds params to every custom action step, so a ChoiceList can say which option was picked. */
function withCustomParams(plan: ActionPlan, extra: Record<string, unknown>): ActionPlan {
  return {
    ...plan,
    steps: plan.steps.map((step) =>
      step.type === 'custom_action' ? { ...step, params: { ...step.params, ...extra } } : step,
    ),
  };
}

/** The picture icon drawn in an image frame until its picture loads: a frame with a sun and two hills. */
const PICTURE_ICON = [
  '############',
  '#..........#',
  '#.......##.#',
  '#.......##.#',
  '#..........#',
  '#...#......#',
  '#..###..#..#',
  '#.#####.##.#',
  '############',
];

/**
 * Draws one OpenUI Lang program on a canvas. Parsing, state, expressions, bindings, forms,
 * queries and actions run in lang-core's renderer runtime, driven the way lang-core's headless
 * reference port drives it; this class lays out and draws the evaluated tree and turns pointer,
 * keyboard and gamepad input into the runtime's field writes and action triggers.
 */
export class OpenUICanvasRenderer {
  private readonly library: Library;
  private runtime: RendererRuntime;
  private stopRuntimeListener: () => void = () => {};
  private runtimeMounted = false;
  private pendingRuntimeRender: Promise<void> | null = null;
  private view: RendererView | null = null;
  private evaluatedRoot: ElementNode | null = null;
  /** What is laid out and drawn: the evaluated tree, translated to pixel components in 'standard'. */
  private drawnRoot: ElementNode | null = null;
  private sourceText = '';
  private isComplete = false;
  private theme: ThemePalette;
  private crtEnabled: boolean;
  private options: CanvasRendererOptions;
  private charts: ChartDrawHooks;

  private hitBoxes: HitBox[] = [];
  private inputs = new Map<string, CanvasInput>();
  private images = new Map<string, HTMLImageElement>();
  /** Each loaded image shrunk into chunky pixels for its drawn size, keyed by src and size, so it is scaled once. */
  private pixelatedImages = new Map<string, HTMLCanvasElement>();
  /** A bound slider's value while it is dragged; written to the form once, on release, as react-ui does. */
  private sliderDragValue: number | null = null;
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
    choices: {},
  };

  constructor(options: CanvasRendererOptions = {}, charts: ChartDrawHooks = defaultChartHooks) {
    this.options = options;
    this.charts = charts;
    this.theme = getTheme(options.theme ?? 'rpg16');
    this.crtEnabled = options.crt ?? true;
    this.library = options.library ?? (options.dialect === 'standard' ? standardLibrary : arcadeLibrary);
    this.runtime = this.startRuntime();
  }

  private startRuntime(): RendererRuntime {
    this.stopRuntimeListener();
    this.runtimeMounted = false;
    const runtime = createRendererRuntime({
      library: this.library,
      toolProvider: () => this.options.toolProvider,
      callbacks: () => ({
        onAction: this.options.onAction,
        onParseResult: this.options.onParseResult,
        onError: this.options.onError,
      }),
    });
    this.stopRuntimeListener = runtime.subscribe(() => this.scheduleRuntimeRender());
    return runtime;
  }

  /** Store and query changes render again on the next microtask, as the reference port does. */
  private scheduleRuntimeRender(): void {
    if (this.pendingRuntimeRender) return;
    this.pendingRuntimeRender = Promise.resolve().then(() => {
      this.pendingRuntimeRender = null;
      this.renderRuntime();
    });
  }

  /** Render the current text, then mount (first time) or commit, then pick up what that changed. */
  private renderRuntime(): void {
    const response = this.sourceText || null;
    const isStreaming = !this.isComplete;
    this.runtime.render(response, isStreaming);
    if (this.runtimeMounted) {
      this.runtime.commit();
    } else {
      this.runtimeMounted = true;
      this.runtime.mount();
    }
    const { view, tree } = this.runtime.render(response, isStreaming);
    this.view = view;
    this.evaluatedRoot = tree.root;
    this.drawnRoot =
      this.options.dialect === 'standard' && tree.root
        ? (translateStandard(tree.root, (name, value) => {
            const field = resolveStateField(name, value, view.store, view.evaluationContext, () => undefined, () => {
              throw new Error(`OpenUICanvasRenderer: the standard translation only reads "${name}"`);
            });
            return { value: field.value, isReactive: field.isReactive };
          }) as ElementNode)
        : tree.root;
  }

  /** Resolves once store or query changes from the last input have been rendered. */
  async settled(): Promise<void> {
    while (this.pendingRuntimeRender) await this.pendingRuntimeRender;
  }

  private requireView(): RendererView {
    if (!this.view) throw new Error('OpenUICanvasRenderer: no program has been rendered yet');
    return this.view;
  }

  /** A control's value: a bound $variable, else the form field (react-lang's useStateField). */
  private boundField(name: string, boundValue: unknown, formName: string | undefined, componentType?: string) {
    const view = this.requireView();
    const field = resolveStateField(
      name,
      boundValue,
      view.store,
      view.evaluationContext,
      (fieldName) => view.getFieldValue(formName, fieldName),
      (fieldName, next) => view.setFieldValue(formName, componentType, fieldName, next),
    );
    return { value: field.value, write: (next: unknown) => field.setValue(next) };
  }

  /** A translated standard control's current value: what the runtime holds, else its default. */
  private controlValue(binding: ControlBinding, formName: string | undefined): unknown {
    const { value } = this.boundField(binding.name, binding.value, formName, binding.componentType);
    if (binding.storeDefault) {
      this.requireView().applyDefault({
        formName,
        componentType: binding.componentType,
        name: binding.name,
        existingValue: value,
        defaultValue: binding.defaultValue,
      });
    }
    return value ?? binding.defaultValue;
  }

  /** Writes the value a click on a translated standard control picks. */
  private writeControl(hit: HitBox, pick: (binding: ControlBinding, current: unknown) => unknown): void {
    const binding = hit.meta?.binding as ControlBinding;
    const current = this.controlValue(binding, hit.formName);
    this.boundField(binding.name, binding.value, hit.formName, binding.componentType).write(pick(binding, current));
  }

  private triggerAction(label: string, action: unknown, formName: string | undefined): void {
    const view = this.requireView();
    view
      .triggerAction(label, formName, action as ActionPlan | undefined)
      .catch((err: unknown) => console.error('OpenUI action failed:', label, err));
  }

  /** Release the runtime's store listeners and query manager. */
  dispose(): void {
    this.stopRuntimeListener();
    this.runtime.unmount();
    this.images.clear();
    this.pixelatedImages.clear();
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
    this.hitBoxes = [];
    this.inputState.scrollOffset = 0;
    this.inputState.maxScroll = 0;
    this.inputState.focusedId = null;
    this.inputState.hoveredId = null;
    this.inputState.activeInputId = null;
    this.draggingSlider = null;
    this.sliderDragValue = null;
    this.images.clear();
    this.pixelatedImages.clear();
    this.loadingMessage = 'AWAITING ENCOUNTER UI...';
    this.options.onActiveInputChange?.(null);
    this.runtime.unmount();
    this.runtime = this.startRuntime();
    this.view = null;
    this.evaluatedRoot = null;
    this.drawnRoot = null;
    this.options.onParseResult?.(null);
  }

  setSource(lang: string, complete = true): ParseResult | null {
    const prevLen = this.sourceText.length;
    this.sourceText = lang;
    this.isComplete = complete;
    if (lang.length > prevLen && !complete) {
      this.lastStreamAt = performance.now();
      this.options.onAudioEvent?.('blip');
    } else if (prevLen === 0) {
      this.lastStreamAt = performance.now();
    }
    this.renderRuntime();
    return this.runtime.getParseResult();
  }

  /** Replace the program without resetting scrollOffset, tabs, inputs, or showing loading flicker. */
  updateSourceInPlace(lang: string): ParseResult | null {
    this.sourceText = lang;
    this.isComplete = true;
    this.renderRuntime();
    return this.runtime.getParseResult();
  }

  appendChunk(chunk: string, complete = false): ParseResult | null {
    this.sourceText += chunk;
    this.isComplete = complete;
    this.lastStreamAt = performance.now();
    if (chunk.length > 0) {
      this.options.onAudioEvent?.('blip');
    }
    this.renderRuntime();
    return this.runtime.getParseResult();
  }

  getSource(): string {
    return this.sourceText;
  }

  /** The raw (unevaluated) parse result. */
  getParseResult(): ParseResult | null {
    return this.runtime.getParseResult();
  }

  /** The evaluated tree the canvas draws. */
  getEvaluatedRoot(): ElementNode | null {
    return this.evaluatedRoot;
  }

  /** What components read: the runtime's store, field values and action trigger. */
  getView(): RendererView | null {
    return this.view;
  }

  getHitBoxes(): HitBox[] {
    return this.hitBoxes;
  }

  getFormValues(): Record<string, unknown> {
    return {
      toggles: { ...this.inputState.toggles },
      sliders: { ...this.inputState.sliders },
      selects: { ...this.inputState.selects },
      inputs: Object.fromEntries([...this.inputs.values()].map((i) => [i.name, inputText(i)])),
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

    const rootEl = this.drawnRoot;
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
    this.inputs = new Map();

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
        undefined,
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
    formName: string | undefined,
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
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes, formName);
        }
        return;
      }

      case 'Form': {
        const childFormName = asString(props.name) || formName;
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes, childFormName);
        }
        return;
      }

      case 'Card': {
        if (props.variant === 'sunk') {
          drawNineSliceFrame(ctx, rect, this.theme, { bg: this.theme.panelBgAlt, shadow: false, borderWidth: 1 });
        } else if (props.variant !== 'clear') {
          drawNineSliceFrame(ctx, rect, this.theme, { bg: this.theme.panelBg });
        }
        for (const child of node.children) {
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes, formName);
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
            stacked: props.stacked === true,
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
            fill: props.fill === true,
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
          formName,
          statementId: el.statementId,
        });
        return;
      }

      case 'Slider': {
        const name = asString(props.name, 'slider');
        const label = asString(props.label, name);
        const min = asNumber(props.min, 0);
        const max = Math.max(min + 1, asNumber(props.max, 100));
        const step = Math.max(0.01, asNumber(props.step, 1));
        const binding = props.binding as ControlBinding | undefined;
        let val: number;
        const boxId = `slider:${formName ?? ''}:${name}`;
        if (binding) {
          const dragged = this.draggingSlider?.id === boxId ? this.sliderDragValue : null;
          val = dragged ?? asNumber(asArray(this.controlValue(binding, formName))[0], min);
        } else {
          val = this.inputState.sliders[name] ?? asNumber(props.defaultValue, Math.round((min + max) / 2));
          this.inputState.sliders[name] = val;
        }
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
          formName,
          meta: { name, min, max, step, binding, value: val },
        });
        return;
      }

      case 'Toggle': {
        const name = asString(props.name, 'toggle');
        const label = asString(props.label, name);
        const binding = props.binding as ControlBinding | undefined;
        let checked: boolean;
        if (binding) {
          const group = { ...(binding.defaultValue as object), ...(this.controlValue(binding, formName) as object) };
          checked = (group as Record<string, unknown>)[binding.itemKey ?? ''] === true;
        } else {
          checked = this.inputState.toggles[name] ?? Boolean(props.defaultChecked);
          this.inputState.toggles[name] = checked;
        }
        const boxId = `toggle:${formName ?? ''}:${name}`;
        const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;

        drawNineSliceFrame(ctx, rect, this.theme, {
          bg: this.theme.panelBgAlt,
          highlighted: active,
          shadow: false,
          borderWidth: 1,
        });
        if (props.look === 'checkbox') {
          ctx.fillStyle = this.theme.borderOuter;
          ctx.fillRect(rect.x + 8, rect.y + 9, 16, 16);
          ctx.fillStyle = checked ? this.theme.success : this.theme.panelBg;
          ctx.fillRect(rect.x + 10, rect.y + 11, 12, 12);
          if (checked) drawPixelText(ctx, '√', rect.x + 16, rect.y + 11, this.theme.accentText, 9, this.theme.fontFamily, 'center');
          drawFittedPixelText(ctx, label, rect.x + 32, rect.y + 11, rect.w - 40, this.theme.text, 9, 7, this.theme.fontFamily);
        } else {
          drawFittedPixelText(ctx, label, rect.x + 10, rect.y + 11, rect.w - 72, this.theme.text, 9, 7, this.theme.fontFamily);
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
        }
        if (props.hint) {
          drawFittedPixelText(ctx, asString(props.hint), rect.x + (props.look === 'checkbox' ? 32 : 10), rect.y + 28, rect.w - 40, this.theme.textMuted, 8, 6, this.theme.fontFamily);
        }

        hitBoxes.push({ id: boxId, kind: 'toggle', rect, label, formName, meta: { name, binding, checked } });
        return;
      }

      case 'Select': {
        const name = asString(props.name, 'select');
        const label = asString(props.label, name);
        const options = asArray<string>(props.options).map((o) => asString(o));
        const binding = props.binding as ControlBinding | undefined;
        let idx: number;
        if (binding) {
          idx = (binding.values ?? []).indexOf(asString(this.controlValue(binding, formName)));
        } else {
          idx =
            options.length > 0
              ? (this.inputState.selects[name] ?? asNumber(props.defaultIndex, 0)) % options.length
              : 0;
          this.inputState.selects[name] = idx;
        }
        const boxId = `select:${formName ?? ''}:${name}`;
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

        hitBoxes.push({ id: boxId, kind: 'select', rect, label, formName, meta: { name, count: options.length, binding, index: idx } });
        return;
      }

      case 'Input': {
        const name = asString(props.name, 'input');
        const label = asString(props.label, '');
        const placeholder = asString(props.placeholder, 'Type here...');
        const boxId = `input:${formName ?? ''}:${name}`;
        const input: CanvasInput = {
          name,
          defaultText: asString(props.defaultValue, ''),
          field: () => this.boundField(name, props.value, formName, 'input'),
        };
        this.inputs.set(boxId, input);
        const value = inputText(input);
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
        const visible = props.mask ? '•'.repeat(value.length) : value;
        const shown = visible ? (isTyping ? `${visible}_` : visible) : isTyping ? '_' : placeholder;
        const lines = props.rows ? wrapPixelText(ctx, shown, inputRect.w - 20, 9, this.theme.fontFamily) : [shown.slice(-34)];
        const maxLines = Math.max(1, Math.floor((inputRect.h - 12) / 14));
        lines.slice(-maxLines).forEach((line, i) => {
          drawPixelText(
            ctx,
            line,
            inputRect.x + 10,
            inputRect.y + 10 + i * 14,
            value || isTyping ? this.theme.text : this.theme.textMuted,
            9,
            this.theme.fontFamily,
          );
        });
        hitBoxes.push({
          id: boxId,
          kind: 'input',
          rect: inputRect,
          label: label || name,
          formName,
          statementId: el.statementId,
          meta: { name },
        });
        return;
      }

      case 'ChoiceList': {
        const name = asString(props.name, 'choice');
        const opts = asArray<{ label?: string; value?: string; hint?: string }>(props.options);
        const binding = props.binding as ControlBinding | undefined;
        const current = binding ? this.controlValue(binding, formName) : undefined;
        const isSelected = (i: number): boolean => {
          if (!binding) return this.inputState.choices[name] === i;
          return selectedValues(Boolean(binding.multiple), current).includes(binding.values?.[i] ?? '');
        };
        const chipRects = node.extra?.chipRects as Rect[] | undefined;
        const itemH = asNumber(node.extra?.itemH, 40);
        for (let i = 0; i < opts.length; i++) {
          const opt = opts[i];
          const itemRect: Rect = chipRects
            ? { x: rect.x + chipRects[i].x, y: rect.y + chipRects[i].y, w: chipRects[i].w, h: chipRects[i].h }
            : { x: rect.x, y: rect.y + i * (itemH + 6), w: rect.w, h: itemH };
          const boxId = `choice:${formName ?? ''}:${name}:${i}`;
          const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
          const selected = isSelected(i);
          const lbl = asString(opt?.label, `Option ${i + 1}`);
          drawNineSliceFrame(ctx, itemRect, this.theme, {
            bg: selected ? (chipRects ? this.theme.accent : this.theme.panelBgAlt) : this.theme.panelBg,
            borderColor: selected ? this.theme.success : active ? this.theme.borderHighlight : this.theme.borderInner,
            highlighted: active || selected,
            shadow: false,
            borderWidth: 1,
          });
          if (chipRects) {
            drawFittedPixelText(ctx, lbl, itemRect.x + itemRect.w / 2, itemRect.y + 8, itemRect.w - 10, selected ? this.theme.accentText : this.theme.text, 9, 7, this.theme.fontFamily, 'center');
          } else {
            const mark = selected ? '♦' : active ? '▶' : '◊';
            drawFittedPixelText(ctx, `${mark} ${lbl}`, itemRect.x + 10, itemRect.y + 8, itemRect.w - 20, selected ? this.theme.success : this.theme.text, 9, 7, this.theme.fontFamily);
            if (opt?.hint) {
              drawFittedPixelText(ctx, asString(opt.hint), itemRect.x + 26, itemRect.y + 23, itemRect.w - 36, this.theme.textMuted, 8, 6, this.theme.fontFamily);
            }
          }
          hitBoxes.push({
            id: boxId,
            kind: 'choice',
            rect: itemRect,
            label: lbl,
            action: props.action,
            formName,
            meta: { name, index: i, value: asString(opt?.value, lbl), binding },
          });
        }
        return;
      }

      case 'TagRow': {
        if (offScreen) return;
        const tags = asArray<{ label?: string; tone?: ToneName }>(props.tags);
        const tagRects = asArray<Rect>(node.extra?.tagRects);
        tags.forEach((tag, i) => {
          const r = tagRects[i];
          const tone = resolveTone(this.theme, tag.tone);
          ctx.fillStyle = this.theme.panelBgAlt;
          ctx.fillRect(rect.x + r.x, rect.y + r.y, r.w, r.h);
          ctx.strokeStyle = tone;
          ctx.lineWidth = 2;
          ctx.strokeRect(rect.x + r.x + 1, rect.y + r.y + 1, r.w - 2, r.h - 2);
          drawFittedPixelText(ctx, asString(tag.label), rect.x + r.x + r.w / 2, rect.y + r.y + 6, r.w - 10, tone, 9, 6, this.theme.fontFamily, 'center');
        });
        return;
      }

      case 'PixelImage': {
        if (offScreen) return;
        const caption = asString(props.caption);
        const frame: Rect = { ...rect, h: rect.h - (caption ? 16 : 0) };
        this.drawPixelImage(ctx, frame, asString(props.src), asString(props.alt, 'IMAGE'), !el.partial);
        if (caption) {
          drawFittedPixelText(ctx, caption, rect.x, frame.y + frame.h + 4, rect.w, this.theme.textMuted, 8, 6, this.theme.fontFamily);
        }
        return;
      }

      case 'ListRow': {
        if (offScreen) return;
        let textX = rect.x + 8;
        if (props.index !== undefined) {
          ctx.fillStyle = this.theme.accent;
          ctx.fillRect(rect.x, rect.y + 4, 20, 20);
          drawPixelText(ctx, asString(props.index), rect.x + 10, rect.y + 9, this.theme.accentText, 8, this.theme.fontFamily, 'center');
          textX = rect.x + 28;
        } else if (props.image) {
          this.drawPixelImage(ctx, { x: rect.x, y: rect.y + 2, w: rect.h - 4, h: rect.h - 4 }, asString(props.image), '', !el.partial);
          textX = rect.x + rect.h + 4;
        }
        const actionLabel = asString(props.actionLabel);
        const buttonW = actionLabel ? Math.min(96, Math.max(56, actionLabel.length * 8 + 16)) : 0;
        const textW = rect.x + rect.w - textX - buttonW - 8;
        drawFittedPixelText(ctx, asString(props.title), textX, rect.y + 8, textW, this.theme.text, 9, 7, this.theme.fontFamily);
        if (props.subtitle) {
          drawFittedPixelText(ctx, asString(props.subtitle), textX, rect.y + 23, textW, this.theme.textMuted, 8, 6, this.theme.fontFamily);
        }
        if (actionLabel) {
          const buttonRect: Rect = { x: rect.x + rect.w - buttonW, y: rect.y + 2, w: buttonW, h: 24 };
          const boxId = `btn:${node.id}`;
          const active = this.inputState.hoveredId === boxId || this.inputState.focusedId === boxId;
          drawNineSliceFrame(ctx, buttonRect, this.theme, { bg: this.theme.panelBgAlt, highlighted: active, shadow: false, borderWidth: 1 });
          drawFittedPixelText(ctx, actionLabel, buttonRect.x + buttonW / 2, buttonRect.y + 7, buttonW - 8, this.theme.text, 8, 6, this.theme.fontFamily, 'center');
          hitBoxes.push({ id: boxId, kind: 'button', rect: buttonRect, label: actionLabel, action: props.action, formName, statementId: el.statementId });
        }
        return;
      }

      case 'KeyValueRow': {
        if (offScreen) return;
        const color = props.emphasis ? this.theme.accent : this.theme.text;
        ctx.fillStyle = this.theme.panelBgAlt;
        ctx.fillRect(rect.x, rect.y + rect.h - 1, rect.w, 1);
        drawFittedPixelText(ctx, asString(props.left), rect.x + 4, rect.y + 5, rect.w * 0.6, color, 9, 7, this.theme.fontFamily);
        drawFittedPixelText(ctx, asString(props.right), rect.x + rect.w - 4, rect.y + 5, rect.w * 0.38, color, 9, 7, this.theme.fontFamily, 'right');
        return;
      }

      case 'HorizontalBarChart': {
        if (offScreen) return;
        drawHorizontalBarChart(
          ctx,
          rect,
          {
            labels: asArray(props.labels).map((l) => asString(l)),
            series: asArray<BarChartProps['series'][number]>(props.series),
            stacked: props.stacked === true,
          },
          this.theme,
          animT,
        );
        return;
      }

      case 'PieChart': {
        if (offScreen) return;
        drawPieChart(ctx, rect, { slices: asArray<ChartSlice>(props.slices), donut: props.donut === true, semi: props.semi === true }, this.theme, animT);
        return;
      }

      case 'RadialChart': {
        if (offScreen) return;
        drawRadialChart(ctx, rect, { slices: asArray<ChartSlice>(props.slices) }, this.theme, animT);
        return;
      }

      case 'StackedBar': {
        if (offScreen) return;
        drawStackedBar(ctx, rect, { slices: asArray<ChartSlice>(props.slices) }, this.theme, animT);
        return;
      }

      case 'ScatterChart': {
        if (offScreen) return;
        drawScatterChart(
          ctx,
          rect,
          {
            datasets: asArray(props.datasets),
            xLabel: props.xLabel ? asString(props.xLabel) : undefined,
            yLabel: props.yLabel ? asString(props.yLabel) : undefined,
          },
          this.theme,
          animT,
        );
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
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes, formName);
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
          this.drawLayoutNode(ctx, child, originX, originY, animT, hitBoxes, formName);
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

  /**
   * An image in a pixel frame. In a browser the picture fills the frame, cropped to fit, and is drawn in
   * chunky pixels scaled up without smoothing, so photos match the arcade; until it loads, if it fails,
   * or where there is no DOM, the frame shows a picture icon and the alt text.
   * An address still inside an open string may be cut short, so it is fetched only when the stream
   * has no string or bracket left open; a picture already fetched keeps drawing while later statements stream.
   */
  private drawPixelImage(ctx: CanvasRenderingContext2D, frame: Rect, src: string, alt: string, addressSettled: boolean): void {
    drawNineSliceFrame(ctx, frame, this.theme, { bg: this.theme.panelBgAlt, shadow: false, borderWidth: 1 });
    const inner: Rect = { x: frame.x + 2, y: frame.y + 2, w: frame.w - 4, h: frame.h - 4 };
    if (inner.w <= 0 || inner.h <= 0) return;
    const image = src && (addressSettled || this.images.has(src)) ? this.loadImage(src) : null;
    if (image?.complete && image.naturalWidth > 0 && image.naturalHeight > 0) {
      const key = `${src}|${inner.w}x${inner.h}`;
      let small = this.pixelatedImages.get(key);
      if (!small) {
        small = document.createElement('canvas');
        // Big frames use 4px pixels; small ones, like a 36px list icon, use smaller pixels so the picture stays readable.
        const pixelSize = Math.min(4, Math.max(1, Math.floor(Math.min(inner.w, inner.h) / 24)));
        small.width = Math.max(1, Math.round(inner.w / pixelSize));
        small.height = Math.max(1, Math.round(inner.h / pixelSize));
        const smallCtx = small.getContext('2d');
        if (!smallCtx) throw new Error('OpenUICanvasRenderer: no 2D context to pixelate an image');
        // Fill the frame and crop the overflow, as react-ui's object-fit: cover does.
        const scale = Math.max(inner.w / image.naturalWidth, inner.h / image.naturalHeight);
        const cropW = inner.w / scale;
        const cropH = inner.h / scale;
        smallCtx.drawImage(image, (image.naturalWidth - cropW) / 2, (image.naturalHeight - cropH) / 2, cropW, cropH, 0, 0, small.width, small.height);
        this.pixelatedImages.set(key, small);
      }
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(small, inner.x, inner.y, inner.w, inner.h);
      ctx.restore();
      return;
    }
    const showAlt = Boolean(alt);
    const iconArea = showAlt ? inner.h - 22 : inner.h;
    const cell = Math.floor(Math.min(inner.w / (PICTURE_ICON[0].length + 4), iconArea / (PICTURE_ICON.length + 4)));
    if (cell < 1) return;
    const iconX = Math.round(inner.x + (inner.w - PICTURE_ICON[0].length * cell) / 2);
    const iconY = Math.round(inner.y + (iconArea - PICTURE_ICON.length * cell) / 2);
    ctx.fillStyle = this.theme.textMuted;
    PICTURE_ICON.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        if (row[c] === '#') ctx.fillRect(iconX + c * cell, iconY + r * cell, cell, cell);
      }
    });
    if (showAlt) {
      drawFittedPixelText(ctx, alt, inner.x + inner.w / 2, inner.y + inner.h - 16, inner.w - 12, this.theme.textMuted, 8, 6, this.theme.fontFamily, 'center');
    }
  }

  private loadImage(src: string): HTMLImageElement | null {
    if (typeof Image === 'undefined') return null;
    let image = this.images.get(src);
    if (!image) {
      image = new Image();
      image.crossOrigin = 'anonymous';
      image.src = src;
      this.images.set(src, image);
    }
    return image;
  }

  hitTest(x: number, y: number): HitBox | null {
    return this.hitBoxes.find((b) => pointInRect(x, y, b.rect)) ?? null;
  }

  getActiveInputMeta(): { id: string; name: string; value: string } | null {
    const id = this.inputState.activeInputId;
    const input = id ? this.inputs.get(id) : undefined;
    if (!id || !input) return null;
    return { id, name: input.name, value: inputText(input) };
  }

  /** Set a drawn Input's text by name, as the mobile keyboard overlay does. */
  setInputValue(name: string, value: string): void {
    const input = [...this.inputs.values()].find((i) => i.name === name);
    if (!input) throw new Error(`OpenUICanvasRenderer: no Input named "${name}" is drawn`);
    input.field().write(value);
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
    if (hit.rect.w <= 0 || this.controlLocked(hit)) return true;
    const value = sliderValueAt(hit, x);
    if (hit.meta?.binding) this.sliderDragValue = value;
    else this.setSlider(hit, value);
    return true;
  }

  private setSlider(hit: HitBox, value: number): void {
    if (hit.meta?.binding) {
      this.writeControl(hit, () => [value]);
      hit.meta.value = value;
    } else {
      this.inputState.sliders[asString(hit.meta?.name)] = value;
    }
  }

  endSliderDrag(): void {
    const hit = this.draggingSlider;
    if (hit && this.sliderDragValue !== null) this.setSlider(hit, this.sliderDragValue);
    this.draggingSlider = null;
    this.sliderDragValue = null;
  }

  /** react-ui disables its form controls while the program streams; a translated control ignores input then too. */
  private controlLocked(hit: HitBox): boolean {
    return Boolean(hit.meta?.binding) && !this.isComplete;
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
    const activeInput = this.inputState.activeInputId
      ? this.inputs.get(this.inputState.activeInputId)
      : undefined;
    if (activeInput) {
      if (key === 'Escape' || key === 'Enter') {
        this.blurActiveInput();
        this.options.onAudioEvent?.('confirm');
        return true;
      }
      if (key === 'Backspace') {
        activeInput.field().write(inputText(activeInput).slice(0, -1));
        return true;
      }
      if (key.length === 1) {
        activeInput.field().write(inputText(activeInput) + key);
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
    if (this.controlLocked(hit)) return;
    const prevInputId = this.inputState.activeInputId;
    this.inputState.activeInputId = hit.kind === 'input' ? hit.id : null;
    if (hit.kind === 'input') {
      this.options.onActiveInputChange?.(this.getActiveInputMeta());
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
        if (hit.meta?.binding) {
          this.writeControl(hit, (b, group) => ({
            ...(b.defaultValue as object),
            ...(group as object),
            [b.itemKey ?? '']: hit.meta?.checked !== true,
          }));
        } else {
          this.inputState.toggles[name] = !this.inputState.toggles[name];
        }
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'select': {
        const name = asString(hit.meta?.name);
        const count = Math.max(1, asNumber(hit.meta?.count, 1));
        if (hit.meta?.binding) {
          this.writeControl(hit, (b) => b.values?.[(asNumber(hit.meta?.index, -1) + 1) % count]);
        } else {
          this.inputState.selects[name] = ((this.inputState.selects[name] ?? 0) + 1) % count;
        }
        this.options.onAudioEvent?.('click');
        return;
      }
      case 'slider': {
        const name = asString(hit.meta?.name);
        const min = asNumber(hit.meta?.min, 0);
        const max = asNumber(hit.meta?.max, 100);
        const step = Math.max(0.01, asNumber(hit.meta?.step, 1));
        let next: number;
        if (pointerX !== undefined && hit.rect.w > 0) {
          next = sliderValueAt(hit, pointerX);
        } else {
          const cur = hit.meta?.binding ? asNumber(hit.meta.value, min) : (this.inputState.sliders[name] ?? min);
          next = cur + step > max ? min : snapToStep(cur + step, min, max, step);
        }
        this.setSlider(hit, next);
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
        this.options.onAudioEvent?.('confirm');
        if (hit.meta?.binding) {
          // React's radios keep a pick; chips and option cards toggle it off again.
          const value = asString(hit.meta.value);
          this.writeControl(hit, (b, current) => {
            const picked = selectedValues(Boolean(b.multiple), current);
            if (b.multiple) return picked.includes(value) ? picked.filter((v) => v !== value) : [...picked, value];
            return picked[0] === value && b.storeDefault ? undefined : value;
          });
          if (hit.action) this.triggerAction(hit.label, hit.action, hit.formName);
          return;
        }
        this.inputState.choices[name] = index;
        const plan = hit.action as ActionPlan | undefined;
        this.triggerAction(
          hit.label,
          plan?.steps ? withCustomParams(plan, { choiceName: name, choiceValue: hit.meta?.value }) : plan,
          hit.formName,
        );
        return;
      }
      case 'button': {
        this.options.onAudioEvent?.('confirm');
        this.triggerAction(hit.label, hit.action, hit.formName);
        return;
      }
      case 'tarot':
      case 'dice':
      case 'coin':
      case 'skull':
      case 'slot':
      case 'chamber': {
        this.options.onAudioEvent?.(hit.kind === 'dice' && hit.meta?.role === 'die' ? 'click' : 'confirm');
        this.triggerAction(hit.label, hit.action, hit.formName);
        return;
      }
    }
  }
}

export { isElementNode };
