import type { ActionEvent, ElementNode, Library, OpenUIError, ParseResult } from '@openuidev/lang-core';
import type { ToolProviderInput } from '@openuidev/lang-core/runtime';

export type ThemeId = 'rpg16' | 'dmg' | 'crt' | 'nes';

export interface ThemePalette {
  id: ThemeId;
  name: string;
  bg: string;
  panelBg: string;
  panelBgAlt: string;
  borderOuter: string;
  borderInner: string;
  borderHighlight: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  success: string;
  warning: string;
  danger: string;
  info: string;
  chartPalette: string[];
  scanlineAlpha: number;
  fontFamily: string;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface HitBox {
  id: string;
  kind:
    | 'button'
    | 'tab'
    | 'accordion'
    | 'toggle'
    | 'slider'
    | 'select'
    | 'input'
    | 'choice'
    | 'tarot'
    | 'dice'
    | 'coin'
    | 'skull'
    | 'slot'
    | 'chamber';
  rect: Rect;
  label: string;
  action?: unknown;
  /** The enclosing Form's name: actions and fields are scoped to it. */
  formName?: string;
  /** The statement that drew this box, for driving a program by its ids. */
  statementId?: string;
  meta?: Record<string, unknown>;
}

export interface TarotCardSpec {
  id: string;
  numeral: string;
  name: string;
  subtitle?: string;
  effect: string;
  curse?: string;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info';
  reversed?: boolean;
  action?: unknown;
}

export interface TarotHandProps {
  cards: TarotCardSpec[];
  title?: string;
  selectedId?: string;
}

export interface DiceSpec {
  sides: number;
  value: number;
  locked?: boolean;
  cursed?: boolean;
  used?: boolean;
}

export interface DiceTrayProps {
  dice: DiceSpec[];
  target?: number;
  label?: string;
  rollAction?: unknown;
  hint?: string;
  selectedIndex?: number;
}

export interface CoinSpec {
  face: 'heads' | 'tails' | 'edge';
  label?: string;
}

export interface CoinFlipProps {
  coins: CoinSpec[];
  label?: string;
  headsReward?: string;
  tailsRisk?: string;
  streak?: number;
  flipAction?: unknown;
}

export interface SkullTrackProps {
  skulls: number;
  maxSkulls: number;
  checkpointTitle?: string;
  ruleTwist?: string;
  pushAction?: unknown;
  cashoutAction?: unknown;
}

export interface SlotItemSpec {
  id: string;
  name: string;
  rule: string;
  formula: string;
  pill?: string;
  used?: boolean;
  locked?: boolean;
  highlighted?: boolean;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info';
  action?: unknown;
}

export interface SlotBoardProps {
  slots: SlotItemSpec[];
  title?: string;
  selectedDieLabel?: string;
}

export interface ChamberRackProps {
  liveCount: number;
  blankCount: number;
  nextPeek?: 'live' | 'blank' | null;
  threatDmg?: number;
  title?: string;
  subtitle?: string;
}

export interface ChartSeries {
  label: string;
  values: number[];
  color?: string;
}

export interface BarChartProps {
  title?: string;
  labels: string[];
  series: ChartSeries[];
  maxValue?: number;
  /** Series stack on one bar per label instead of standing side by side. */
  stacked?: boolean;
}

export interface LineChartProps {
  title?: string;
  labels: string[];
  series: ChartSeries[];
  minValue?: number;
  maxValue?: number;
  /** Shade the area under each line (the standard library's AreaChart). */
  fill?: boolean;
}

export interface RadarChartProps {
  title?: string;
  axes: string[];
  series: ChartSeries[];
  maxValue?: number;
}

/** One labelled share of a whole: a pie slice, a radial ring or a stacked-bar segment. */
export interface ChartSlice {
  label: string;
  value: number;
}

export interface PieChartProps {
  slices: ChartSlice[];
  donut?: boolean;
  /** Draw the top half only. */
  semi?: boolean;
}

export interface ScatterChartProps {
  datasets: Array<{ label: string; points: Array<{ x: number; y: number }> }>;
  xLabel?: string;
  yLabel?: string;
}

export interface GaugeProps {
  label: string;
  value: number; // 0..100 or min..max
  min?: number;
  max?: number;
  unit?: string;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info';
}

export interface ProgressBarProps {
  label?: string;
  value: number;
  max?: number;
  segments?: number;
  tone?: 'accent' | 'success' | 'warning' | 'danger' | 'info';
  showValue?: boolean;
}

export type SpriteId =
  | 'hero'
  | 'goblin'
  | 'dragon'
  | 'oracle'
  | 'torch'
  | 'chest'
  | 'skull'
  | 'heart'
  | 'coin'
  | 'sword'
  | 'shield';

export interface SpriteDefinition {
  id: SpriteId;
  width: number;
  height: number;
  palette: Record<string, string>;
  /** Two animation frames, each an array of rows of palette keys ('.' = transparent). */
  frames: [string[], string[]];
}

export type EncounterId = 'run' | 'explore' | 'merchant' | 'dragon' | 'oracle' | 'chest' | 'skull' | 'playground';

export interface JevQuestionAnswer {
  type: 'choice' | 'score' | 'noul';
  choice?: string;
  score?: number;
  noul?: number;
  confidence?: number;
  probabilities?: Record<string, number>;
}

export interface JevDecisionResult {
  model: string;
  latencyMs: number;
  mode: 'live' | 'replay';
  summary: string;
  answers: Record<string, JevQuestionAnswer>;
  raw?: unknown;
  error?: string;
}

export interface RendererInputState {
  focusedId: string | null;
  hoveredId: string | null;
  activeInputId: string | null;
  scrollOffset: number;
  maxScroll: number;
  tabs: Record<string, number>;
  accordions: Record<string, boolean>;
  toggles: Record<string, boolean>;
  sliders: Record<string, number>;
  selects: Record<string, number>;
  choices: Record<string, number>;
}

/**
 * How a translated standard-library control reads and writes its value. The value lives in
 * the runtime (a form field, or a $variable when `value` is bound), as in the React renderer.
 */
export interface ControlBinding {
  /** The field name, as in the standard component's `name` prop. */
  name: string;
  /** The standard `value` prop: a $binding makes the control read and write that variable. */
  value: unknown;
  /** Passed to setFieldValue; React's standard controls pass none except Chips and OptionCards. */
  componentType?: string;
  /** What the control shows while nothing is stored. */
  defaultValue?: unknown;
  /** CheckBoxGroup and SwitchGroup: this toggle's key in the group's record. */
  itemKey?: string;
  /** Option values in drawn order, for Select, RadioGroup, Chips and OptionCards. */
  values?: string[];
  multiple?: boolean;
  /** Chips and OptionCards store their default once streaming ends, as React's do. */
  storeDefault?: boolean;
}

export interface CanvasRendererOptions {
  /**
   * Which component set programs are written against. 'arcade' (the default) is this
   * renderer's own pixel components; 'standard' is OpenUI's standard library (the 82
   * components of @openuidev/react-ui), drawn in pixel art with the same signatures.
   */
  dialect?: 'arcade' | 'standard';
  /** The component library programs are parsed and evaluated against. Defaults to the dialect's. */
  library?: Library;
  /** Tools that Query and Mutation statements call. */
  toolProvider?: ToolProviderInput;
  theme?: ThemeId;
  crt?: boolean;
  muted?: boolean;
  onAction?: (event: ActionEvent) => void;
  onParseResult?: (result: ParseResult | null) => void;
  onError?: (errors: OpenUIError[]) => void;
  onAudioEvent?: (kind: 'blip' | 'hover' | 'click' | 'confirm') => void;
  onActiveInputChange?: (active: { id: string; name: string; value: string } | null) => void;
}

export type { ActionEvent, ElementNode, OpenUIError, ParseResult };
