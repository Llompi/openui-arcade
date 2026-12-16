// Turns a program written against OpenUI's standard library (82 components, the
// signatures in openui-standard-library.json) into the pixel components this renderer
// draws. Runs on the evaluated tree, so $state, expressions and actions have already
// been resolved by lang-core. Form controls keep their standard field name and
// binding, so values land in the runtime's form state exactly as in the React renderer.
import { isElementNode, type ElementNode } from '@openuidev/lang-core';
import type { ControlBinding } from '../types.ts';

type Props = Record<string, unknown>;

/**
 * Reads a reactive prop (a `$binding`) as react-lang's useStateField would: its current value and
 * whether it is bound. The renderer passes one backed by the runtime's store; store changes
 * re-run the translation, so a bound Modal or Callout opens and closes with its $variable.
 */
export type ReadBinding = (name: string, value: unknown) => { value: unknown; isReactive: boolean };
const readLiteral: ReadBinding = (_name, value) => ({ value, isReactive: false });
let currentReadBinding: ReadBinding = readLiteral;
const isTrue = (v: unknown) => v === true || v === 'true';
type Tone = 'accent' | 'success' | 'warning' | 'danger' | 'info';

const text = (v: unknown, fallback = ''): string =>
  typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : fallback;
const list = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const record = (v: unknown): Props => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Props) : {});

function node(source: ElementNode, typeName: string, props: Props, part = ''): ElementNode {
  return {
    type: 'element',
    typeName,
    props,
    partial: source.partial,
    statementId: source.statementId,
    componentId: part ? `${source.componentId ?? source.typeName}~${part}` : source.componentId,
  };
}

const TONES: Record<string, Tone | undefined> = {
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'danger',
  danger: 'danger',
  neutral: undefined,
};

// Lucide icon names drawn as one glyph from the pixel font (Press Start 2P). Every glyph here is in
// that font, so the browser never swaps fonts mid-line. Anything else draws as a diamond.
const ICON_GLYPHS: Record<string, string> = {
  check: '√',
  'check-circle': '√',
  x: 'x',
  close: 'x',
  star: '☆',
  heart: '♥',
  'alert-triangle': '!',
  'triangle-alert': '!',
  info: 'i',
  sun: '*',
  play: '▶',
  'arrow-right': '→',
  'arrow-left': '←',
  'arrow-up': '↑',
  'arrow-down': '↓',
  plus: '+',
  minus: '-',
  music: '♪',
};

function iconGlyph(icon: unknown): string {
  const name = isElementNode(icon) ? text(icon.props.name) : text(icon);
  return ICON_GLYPHS[name.toLowerCase()] ?? '♦';
}

const children = (v: unknown): unknown[] => list(v).map(translateValue);
const stack = (source: ElementNode, items: unknown[], part: string, gap = 8) =>
  node(source, 'Stack', { children: items, gap }, part);

function textLines(source: ElementNode, value: string, subtext: string, part: string, bold = false): ElementNode {
  const main = node(source, 'TextContent', { text: value, variant: bold ? 'subtitle' : 'body' }, `${part}v`);
  if (!subtext) return main;
  return stack(source, [main, node(source, 'TextContent', { text: subtext, variant: 'muted' }, `${part}s`)], part, 2);
}

function trendText(trend: unknown): string {
  const t = record(trend);
  if (t.direction !== 'up' && t.direction !== 'down') return '';
  return `${t.direction === 'up' ? '▲' : '▼'} ${text(t.value)}%`;
}

function seriesOf(series: unknown) {
  return list(series)
    .filter(isElementNode)
    .map((s) => ({ label: text(s.props.category), values: list<number>(s.props.values) }));
}

function slicesOf(labels: unknown, values: unknown) {
  const names = list(labels).map((l) => text(l));
  return list<number>(values).map((value, i) => ({ label: names[i] ?? `#${i + 1}`, value }));
}

function binding(props: Props, extra: Partial<ControlBinding> = {}): ControlBinding {
  return { name: text(props.name), value: props.value, ...extra };
}

/** No image is fetched while its statement streams, so a half-written URL is never requested. */
const imageSrc = (el: ElementNode, src: unknown) => (el.partial ? '' : text(src));

function calloutHidden(p: Props): boolean {
  const visible = currentReadBinding('visible', p.visible);
  return visible.isReactive && !isTrue(visible.value);
}

/** Items that have a value, as react-ui filters them; a streaming item with no value yet is not drawn. */
function valuedItems(items: unknown): ElementNode[] {
  const seen = new Set<string>();
  return list(items)
    .filter(isElementNode)
    .filter((it) => {
      const value = text(it.props.value);
      if (!value || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
}

function choiceItems(items: unknown, titleKey: string, hintKey: string) {
  return valuedItems(items)
    .map((it) => ({
      label: text(it.props[titleKey], text(it.props.value)),
      value: text(it.props.value),
      hint: text(it.props[hintKey]) || undefined,
    }));
}

/** Pixel counterparts of each standard component, keyed by its standard name. */
const TRANSLATORS: Record<string, (el: ElementNode, p: Props) => unknown> = {
  // Layout
  Stack: (el, p) =>
    node(el, p.direction === 'row' ? 'Row' : 'Stack', { children: children(p.children), gap: GAPS[text(p.gap, 'm')] }),
  Card: (el, p) =>
    node(el, 'Card', {
      children: [node(el, p.direction === 'row' ? 'Row' : 'Stack', { children: children(p.children), gap: GAPS[text(p.gap, 'm')] }, 'body')],
      variant: p.variant,
    }),
  CardHeader: (el, p) => node(el, 'CardHeader', { title: text(p.title), subtitle: p.subtitle }),
  Tabs: (el, p) =>
    node(el, 'Tabs', {
      items: list(p.items)
        .filter(isElementNode)
        .map((tab, i) => ({ label: text(tab.props.trigger), content: stack(el, children(tab.props.content), `tab${i}`) })),
    }),
  Accordion: (el, p) =>
    node(el, 'Accordion', {
      items: list(p.items)
        .filter(isElementNode)
        .map((item, i) => ({ title: text(item.props.trigger), content: stack(el, children(item.props.content), `acc${i}`) })),
    }),
  Steps: (el, p) =>
    stack(
      el,
      list(p.items)
        .filter(isElementNode)
        .map((step, i) =>
          node(el, 'ListRow', { index: i + 1, title: text(step.props.title), subtitle: text(step.props.details) }, `step${i}`),
        ),
      'steps',
      6,
    ),
  Carousel: (el, p) =>
    node(el, 'Row', {
      children: list(p.children).map((slide, i) => node(el, 'Card', { children: children(slide), variant: p.variant }, `slide${i}`)),
    }),
  Separator: (el) => node(el, 'Divider', {}),
  // Shown only while open is true, as react-ui's Modal. There is no X: a button that @Sets $open closes it.
  Modal: (el, p) =>
    !isTrue(currentReadBinding('open', p.open).value)
      ? null
      : node(el, 'Card', { header: node(el, 'CardHeader', { title: text(p.title), badge: '♦' }, 'title'), children: children(p.children) }),

  // Content
  TextContent: (el, p) => node(el, 'TextContent', { text: text(p.text), variant: TEXT_SIZES[text(p.size, 'default')] }),
  MarkDownRenderer: (el, p) => markdown(el, text(p.textMarkdown)),
  // A bound visible hides the Callout once false, as react-ui's; an unbound one always shows.
  Callout: (el, p) =>
    calloutHidden(p) ? null : node(el, 'Callout', { title: text(p.title), message: text(p.description), tone: TONES[text(p.variant)] }),
  TextCallout: (el, p) => node(el, 'Callout', { title: text(p.title), message: text(p.description), tone: TONES[text(p.variant)] }),
  Image: (el, p) => node(el, 'PixelImage', { src: imageSrc(el, p.src), alt: text(p.alt) }),
  ImageBlock: (el, p) => node(el, 'PixelImage', { src: imageSrc(el, p.src), alt: text(p.alt) }),
  ImageGallery: (el, p) =>
    node(el, 'Row', {
      children: list(p.images).map((img, i) => {
        const r = record(img);
        return node(el, 'PixelImage', { src: imageSrc(el, r.src), alt: text(r.alt), caption: text(r.details) }, `img${i}`);
      }),
    }),
  CodeBlock: (el, p) =>
    node(el, 'Card', {
      variant: 'sunk',
      children: [
        node(el, 'Tag', { label: text(p.language, 'code') }, 'lang'),
        ...text(p.codeString)
          .split('\n')
          .map((line, i) => node(el, 'TextContent', { text: line || ' ', variant: 'code' }, `line${i}`)),
      ],
    }),
  InlineHeader: (el, p) => node(el, 'CardHeader', { title: text(p.heading), subtitle: p.description }),
  Label: (el, p) => node(el, 'TextContent', { text: text(p.text), variant: 'subtitle' }),

  // Tables
  Table: (el, p) => {
    const cols = list(p.columns).filter(isElementNode);
    const rowCount = Math.max(0, ...cols.map((c) => list(c.props.data).length));
    return node(el, 'Table', {
      columns: cols.map((c, i) => ({ key: `c${i}`, label: text(c.props.label), align: c.props.type === 'number' ? 'right' : 'left' })),
      rows: Array.from({ length: rowCount }, (_, r) =>
        Object.fromEntries(cols.map((c, i) => [`c${i}`, text(list(c.props.data)[r])])),
      ),
    });
  },
  EditableTable: (el, p) => {
    const cols = list(p.columns).map(record);
    return node(el, 'Table', {
      columns: cols.map((c, i) => ({ key: `c${i}`, label: text(c.header, text(c.key)), align: c.type === 'number' ? 'right' : 'left' })),
      rows: list(p.data).map((row) => {
        const values = list(record(row).values);
        return Object.fromEntries(cols.map((_, i) => [`c${i}`, text(values[i])]));
      }),
    });
  },
  EntityList: (el, p) => {
    const rows = [p.header, ...list(p.rows), p.footer].filter((r) => r != null).map(record);
    return stack(
      el,
      rows.map((r, i) =>
        node(el, 'KeyValueRow', { left: text(r.left), right: text(r.right), emphasis: i === 0 && p.header != null }, `row${i}`),
      ),
      'rows',
      2,
    );
  },

  // Charts
  BarChart: (el, p) => node(el, 'BarChart', { labels: p.labels, series: seriesOf(p.series), stacked: p.variant === 'stacked' }),
  LineChart: (el, p) => node(el, 'LineChart', { labels: p.labels, series: seriesOf(p.series) }),
  AreaChart: (el, p) => node(el, 'LineChart', { labels: p.labels, series: seriesOf(p.series), fill: true }),
  RadarChart: (el, p) => node(el, 'RadarChart', { axes: p.labels, series: seriesOf(p.series) }),
  HorizontalBarChart: (el, p) =>
    node(el, 'HorizontalBarChart', { labels: p.labels, series: seriesOf(p.series), stacked: p.variant === 'stacked' }),
  PieChart: (el, p) =>
    node(el, 'PieChart', { slices: slicesOf(p.labels, p.values), donut: p.variant === 'donut', semi: p.appearance === 'semiCircular' }),
  RadialChart: (el, p) => node(el, 'RadialChart', { slices: slicesOf(p.labels, p.values) }),
  SingleStackedBarChart: (el, p) => node(el, 'StackedBar', { slices: slicesOf(p.labels, p.values) }),
  Slice: (el, p) => node(el, 'KeyValueRow', { left: text(p.category), right: text(p.value) }),
  ScatterChart: (el, p) =>
    node(el, 'ScatterChart', {
      datasets: list(p.datasets)
        .filter(isElementNode)
        .map((ds) => ({
          label: text(ds.props.name),
          points: list(ds.props.points)
            .filter(isElementNode)
            .map((pt) => ({ x: Number(pt.props.x), y: Number(pt.props.y) })),
        })),
      xLabel: p.xLabel,
      yLabel: p.yLabel,
    }),

  // Forms
  Form: (el, p) =>
    node(el, 'Form', { name: text(p.name), children: [...children(p.fields), translateValue(p.buttons)], gap: 10 }),
  FormControl: (el, p) =>
    stack(
      el,
      [
        node(el, 'TextContent', { text: text(p.label), variant: 'subtitle' }, 'label'),
        translateValue(p.input),
        p.hint ? node(el, 'TextContent', { text: text(p.hint), variant: 'muted' }, 'hint') : null,
      ].filter(Boolean),
      'control',
      4,
    ),
  Input: (el, p) =>
    node(el, 'Input', { name: text(p.name), placeholder: p.placeholder, value: p.value, mask: p.type === 'password' }),
  TextArea: (el, p) =>
    node(el, 'Input', { name: text(p.name), placeholder: p.placeholder, value: p.value, rows: Math.max(2, Number(p.rows) || 3) }),
  DatePicker: (el, p) =>
    node(el, 'Input', { name: text(p.name), placeholder: p.mode === 'range' ? 'YYYY-MM-DD to YYYY-MM-DD' : 'YYYY-MM-DD', value: p.value }),
  Select: (el, p) => {
    const items = valuedItems(p.items);
    return node(el, 'Select', {
      name: text(p.name),
      label: text(p.placeholder, text(p.name)),
      options: items.map((it) => text(it.props.label)),
      binding: binding(p, { values: items.map((it) => text(it.props.value)) }),
    });
  },
  Slider: (el, p) =>
    node(el, 'Slider', {
      name: text(p.name),
      label: text(p.label, text(p.name)),
      min: p.min,
      max: p.max,
      step: p.step,
      binding: binding(p, { defaultValue: p.defaultValue }),
    }),
  CheckBoxGroup: (el, p) => switches(el, p, 'checkbox'),
  SwitchGroup: (el, p) => switches(el, p, 'switch'),
  RadioGroup: (el, p) => choices(el, p, 'radio', choiceItems(p.items, 'label', 'description'), { defaultValue: p.defaultValue }),
  Chips: (el, p) =>
    choices(el, p, 'chips', choiceItems(p.items, 'label', ''), chipsBinding('Chips', p)),
  OptionCards: (el, p) =>
    choices(el, p, 'cards', choiceItems(p.items, 'title', 'subtitle'), chipsBinding('OptionCards', p)),

  // Buttons
  Button: (el, p) =>
    node(el, 'Button', {
      label: text(p.label),
      action: p.action,
      variant: p.type === 'destructive' ? 'danger' : p.variant === 'tertiary' ? 'ghost' : text(p.variant, 'primary'),
    }),
  Buttons: (el, p) => node(el, 'Buttons', { buttons: children(p.buttons), layout: p.direction }),
  IconButton: (el, p) => node(el, 'Button', { label: iconGlyph(p.icon), action: p.action, variant: p.variant === 'tertiary' ? 'ghost' : text(p.variant, 'secondary') }),

  // Data display
  Tag: (el, p) => node(el, 'Tag', { label: `${p.icon ? `${iconGlyph(p.icon)} ` : ''}${text(p.text)}`, tone: TONES[text(p.variant)] }),
  TagBlock: (el, p) => node(el, 'TagRow', { tags: list(p.tags).map((t) => ({ label: text(t) })) }),
  Icon: (el) => node(el, 'TextContent', { text: iconGlyph(el), variant: 'title' }),
  ListBlock: (el, p) =>
    stack(
      el,
      list(p.items)
        .filter(isElementNode)
        .map((item, i) =>
          node(
            el,
            'ListRow',
            {
              index: p.variant === 'number' ? i + 1 : undefined,
              title: text(item.props.title),
              subtitle: text(item.props.subtitle),
              image: imageSrc(item, record(item.props.image).src) || undefined,
              actionLabel: item.props.actionLabel,
              action: item.props.action,
            },
            `item${i}`,
          ),
        ),
      'items',
      6,
    ),

  // Card building blocks
  Text: (el, p) => textLines(el, text(p.value), text(p.subtext), 't'),
  BoldText: (el, p) => textLines(el, text(p.value), text(p.subtext), 'b', true),
  IconText: (el, p) => textLines(el, `${iconGlyph(p.icon)} ${text(p.title)}`, text(p.subtitle), 'i', Boolean(p.bold)),
  ImageText: (el, p) => node(el, 'ListRow', { title: text(p.title), subtitle: text(p.subtitle), image: imageSrc(el, p.src) }),
  ImageTextLarge: (el, p) =>
    stack(el, [node(el, 'PixelImage', { src: imageSrc(el, p.src), alt: text(p.alt) }, 'img'), textLines(el, text(p.title), text(p.subtitle), 'txt', Boolean(p.bold))], 'large', 6),
  MetricIndicatorInline: (el, p) =>
    node(el, 'StatCard', { label: text(p.subtext), value: text(p.value), delta: trendText(p.trend) || undefined, tone: trendTone(p.trend) }),
  MetricIndicatorWithStrikethrough: (el, p) =>
    node(el, 'StatCard', {
      label: text(p.subtext),
      value: text(p.value),
      delta: [p.previousValue ? `was ${text(p.previousValue)}` : '', trendText(p.trend)].filter(Boolean).join('  ') || undefined,
      tone: trendTone(p.trend),
    }),
  SnippetCardItem: (el, p) => node(el, 'Card', { children: [translateValue(p.lhs), translateValue(p.rhs)].filter(Boolean) }),
  OverviewCardItem: (el, p) => node(el, 'Card', { children: [translateValue(p.top), translateValue(p.bottom)].filter(Boolean) }),
  ContextCardItem: (el, p) =>
    node(el, 'Card', {
      variant: p.bgColor === 'gray' ? 'sunk' : undefined,
      children: [
        p.bgImageSrc ? node(el, 'PixelImage', { src: imageSrc(el, p.bgImageSrc), alt: text(p.bgImageAlt) }, 'bg') : null,
        isElementNode(p.title) ? translateValue(p.title) : node(el, 'TextContent', { text: text(p.title), variant: 'subtitle' }, 'title'),
        p.body ? node(el, 'TextContent', { text: text(p.body) }, 'body') : null,
      ].filter(Boolean),
    }),
  CompositeCardItem: (el, p) => {
    const footer = record(p.footer);
    return node(el, 'Card', {
      children: [translateValue(p.header), ...children(p.body), translateValue(footer.price), translateValue(footer.button)].filter(Boolean),
    });
  },
  VisualCardItem: (el, p) =>
    node(el, 'Card', {
      children: [
        p.bgImageSrc ? node(el, 'PixelImage', { src: imageSrc(el, p.bgImageSrc), alt: text(p.bgImageAlt) }, 'bg') : null,
        translateValue(p.tag),
        translateValue(p.body),
      ].filter(Boolean),
    }),
  SnippetCardBlock: cardBlock,
  OverviewCardBlock: cardBlock,
  ContextCardBlock: cardBlock,
  CompositeCardBlock: cardBlock,
  VisualCardBlock: cardBlock,
};

const GAPS: Record<string, number> = { none: 0, xs: 4, s: 6, m: 10, l: 14, xl: 18, '2xl': 24 };
const TEXT_SIZES: Record<string, string> = {
  small: 'muted',
  default: 'body',
  large: 'subtitle',
  'small-heavy': 'subtitle',
  'large-heavy': 'title',
};

function trendTone(trend: unknown): Tone | undefined {
  const direction = record(trend).direction;
  return direction === 'up' ? 'success' : direction === 'down' ? 'danger' : undefined;
}

function cardBlock(el: ElementNode, p: Props): ElementNode {
  // A block's action fires when one of its cards is clicked in React; here each card
  // is drawn and the block's action goes on a button under the grid.
  const grid = node(el, 'Row', { children: children(p.items) }, 'grid');
  if (!p.action) return grid;
  return stack(el, [grid, node(el, 'Button', { label: 'OPEN', action: p.action, variant: 'secondary' }, 'open')], 'block');
}

// A CheckBoxGroup or SwitchGroup stores one record for the group, { itemName: checked },
// so each toggle drawn for an item writes the whole record with its own key flipped.
function switches(el: ElementNode, p: Props, look: 'checkbox' | 'switch'): ElementNode {
  // An item whose name is still streaming has no key to store under yet.
  const items = list(p.items).filter(isElementNode).filter((item) => text(item.props.name) !== '');
  const defaults = Object.fromEntries(items.map((item) => [text(item.props.name), item.props.defaultChecked === true]));
  return stack(
    el,
    items.map((item, i) => {
      const itemKey = text(item.props.name);
      return node(
        el,
        'Toggle',
        {
          name: `${text(p.name)}.${itemKey}`,
          label: text(item.props.label, itemKey),
          hint: text(item.props.description) || undefined,
          look,
          binding: binding(p, { itemKey, defaultValue: defaults }),
        },
        `opt${i}`,
      );
    }),
    'group',
    6,
  );
}

// Chips and OptionCards write with their component type and store their default, as React's do.
function chipsBinding(componentType: string, p: Props): Partial<ControlBinding> {
  const multiple = p.type === 'multiple';
  return { componentType, multiple, defaultValue: storedDefault(multiple, p.defaultValue), storeDefault: true };
}

/** The default as react-ui stores it (selectionFieldUtils' getStoredDefaultValue): a string for single, string[] for multiple. */
function storedDefault(multiple: boolean, defaultValue: unknown): string | string[] | undefined {
  const strings = list(defaultValue).filter((v): v is string => typeof v === 'string');
  if (!multiple) {
    const first = typeof defaultValue === 'string' ? defaultValue : strings[0];
    return first || undefined;
  }
  if (Array.isArray(defaultValue)) return strings;
  if (typeof defaultValue === 'string') return defaultValue ? [defaultValue] : [];
  return undefined;
}

function choices(
  el: ElementNode,
  p: Props,
  look: 'radio' | 'chips' | 'cards',
  options: ReturnType<typeof choiceItems>,
  extra: Partial<ControlBinding>,
): ElementNode {
  return node(el, 'ChoiceList', {
    name: text(p.name),
    options,
    look,
    binding: binding(p, { values: options.map((o) => o.value), ...extra }),
  });
}

// Markdown drawn as pixel lines: headings, bullets, numbered items and paragraphs.
function markdown(el: ElementNode, source: string): ElementNode {
  const lines = source.split('\n');
  const blocks: ElementNode[] = [];
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^[-*+]\s+(.*)$/.exec(line);
    const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '$1').replace(/[*_`]/g, '').replace(/\[(.+?)\]\((.+?)\)/g, '$1');
    if (heading) {
      blocks.push(node(el, 'TextContent', { text: plain(heading[2]), variant: heading[1].length <= 2 ? 'title' : 'subtitle' }, `md${i}`));
    } else if (bullet) {
      blocks.push(node(el, 'TextContent', { text: `• ${plain(bullet[1])}` }, `md${i}`));
    } else {
      blocks.push(node(el, 'TextContent', { text: plain(line) }, `md${i}`));
    }
  });
  return stack(el, blocks, 'md', 6);
}

/** The pixel tree for a standard-library value; non-element values pass through. */
export function translateStandard(value: unknown, readBinding: ReadBinding = readLiteral): unknown {
  const outer = currentReadBinding;
  currentReadBinding = readBinding;
  try {
    return translateValue(value);
  } finally {
    currentReadBinding = outer;
  }
}

function translateValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(translateValue);
  if (!isElementNode(value)) return value;
  const translate = TRANSLATORS[value.typeName];
  // A name outside the standard library draws as the renderer's visible "[Name] props" box.
  return translate ? translate(value, value.props) : value;
}

/** Names of every standard component this file draws. */
export const TRANSLATED_COMPONENTS = Object.keys(TRANSLATORS);
