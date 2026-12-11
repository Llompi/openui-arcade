import type { ActionEvent, ElementNode, OpenUIError, ParseResult } from '@openuidev/lang-core';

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
  kind: 'button' | 'tab' | 'accordion' | 'toggle' | 'slider' | 'select' | 'input' | 'choice';
  rect: Rect;
  label: string;
  action?: unknown;
  meta?: Record<string, unknown>;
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
}

export interface LineChartProps {
  title?: string;
  labels: string[];
  series: ChartSeries[];
  minValue?: number;
  maxValue?: number;
}

export interface RadarChartProps {
  title?: string;
  axes: string[];
  series: ChartSeries[];
  maxValue?: number;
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

export type EncounterId = 'explore' | 'merchant' | 'dragon' | 'oracle' | 'playground';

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
  inputs: Record<string, string>;
  choices: Record<string, number>;
}

export interface CanvasRendererOptions {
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
