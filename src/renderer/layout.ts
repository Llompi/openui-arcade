import { isElementNode, type ElementNode } from '@openuidev/lang-core';
import {
  measureChamberRackHeight,
  measureCoinFlipHeight,
  measureDiceTrayHeight,
  measureSkullTrackHeight,
  measureSlotBoardHeight,
  measureTarotHandHeight,
} from './fateDraw.ts';
import { measureTextWidth, wrapPixelText } from './pixelDraw.ts';
import type {
  ChamberRackProps,
  CoinFlipProps,
  DiceTrayProps,
  Rect,
  RendererInputState,
  SkullTrackProps,
  SlotBoardProps,
  TarotHandProps,
  ThemePalette,
} from './types.ts';

export interface LayoutNode {
  id: string;
  element: ElementNode;
  rect: Rect;
  children: LayoutNode[];
  wrappedLines?: string[];
  extra?: Record<string, unknown>;
}

export interface LayoutResult {
  root: LayoutNode | null;
  totalHeight: number;
}

export interface LayoutContext {
  ctx: CanvasRenderingContext2D | null;
  theme: ThemePalette;
  inputState: RendererInputState;
  idCounter: number;
}

function nextId(lc: LayoutContext, element: ElementNode, suffix = ''): string {
  const base = element.componentId || element.statementId || element.typeName;
  lc.idCounter += 1;
  return suffix ? `${base}:${suffix}:${lc.idCounter}` : `${base}:${lc.idCounter}`;
}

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

function fontForVariant(variant?: string): number {
  switch (variant) {
    case 'title':
      return 14;
    case 'subtitle':
      return 11;
    case 'code':
    case 'muted':
      return 9;
    case 'body':
    default:
      return 10;
  }
}

/** Places items of the given widths left to right, wrapping to a new row when one won't fit. */
function flowRects(widths: number[], availWidth: number, itemH: number, gap: number): Rect[] {
  const rects: Rect[] = [];
  let cx = 0;
  let cy = 0;
  for (const raw of widths) {
    const itemW = Math.min(availWidth, Math.round(raw));
    if (cx > 0 && cx + itemW > availWidth) {
      cx = 0;
      cy += itemH + gap;
    }
    rects.push({ x: cx, y: cy, w: itemW, h: itemH });
    cx += itemW + gap;
  }
  return rects;
}

function flowHeight(rects: Rect[]): number {
  return rects.reduce((bottom, r) => Math.max(bottom, r.y + r.h), 0);
}

export function layoutElement(
  raw: unknown,
  x: number,
  y: number,
  availWidth: number,
  lc: LayoutContext,
): LayoutNode | null {
  if (!isElementNode(raw)) return null;
  const el = raw;
  const props = el.props ?? {};
  const id = nextId(lc, el);
  const w = Math.max(40, Math.round(availWidth));
  const ff = lc.theme.fontFamily;

  switch (el.typeName) {
    case 'Stack':
    case 'Form': {
      const gap = Math.max(4, asNumber(props.gap, 10));
      const items = asArray(props.children);
      const children: LayoutNode[] = [];
      let cy = y;
      for (const item of items) {
        const child = layoutElement(item, x, cy, w, lc);
        if (child) {
          children.push(child);
          cy += child.rect.h + gap;
        }
      }
      const h = children.length > 0 ? cy - y - gap : 0;
      return { id, element: el, rect: { x, y, w, h }, children };
    }

    case 'Row': {
      const gap = Math.max(4, asNumber(props.gap, 8));
      const items = asArray(props.children).filter(isElementNode);
      if (items.length === 0) {
        return { id, element: el, rect: { x, y, w, h: 0 }, children: [] };
      }
      const hasWideChild = items.some((it) =>
        [
          'BarChart',
          'LineChart',
          'RadarChart',
          'HorizontalBarChart',
          'PieChart',
          'RadialChart',
          'ScatterChart',
          'Table',
          'Card',
          'TarotHand',
          'DiceTray',
          'CoinFlip',
          'SkullTrack',
          'SlotBoard',
          'ChamberRack',
        ].includes(it.typeName),
      );
      const cols = w < 380 ? (hasWideChild ? 1 : Math.min(items.length, 2)) : Math.min(items.length, 4);
      const colW = Math.floor((w - gap * (cols - 1)) / cols);
      const children: LayoutNode[] = [];
      let cy = y;
      for (let i = 0; i < items.length; i += cols) {
        const slice = items.slice(i, i + cols);
        let rowMaxH = 0;
        for (let c = 0; c < slice.length; c++) {
          const cx = x + c * (colW + gap);
          const child = layoutElement(slice[c], cx, cy, colW, lc);
          if (child) {
            children.push(child);
            if (child.rect.h > rowMaxH) rowMaxH = child.rect.h;
          }
        }
        // Equalize heights across the row for crisp grid alignment
        for (let k = children.length - slice.length; k < children.length; k++) {
          if (k >= 0) children[k].rect.h = rowMaxH;
        }
        cy += rowMaxH + gap;
      }
      const h = Math.max(0, cy - y - gap);
      return { id, element: el, rect: { x, y, w, h }, children };
    }

    case 'Card': {
      const pad = 12;
      const innerW = Math.max(40, w - pad * 2);
      const children: LayoutNode[] = [];
      let cy = y + pad;
      const headerNode = isElementNode(props.header) ? props.header : null;
      if (headerNode) {
        const hdr = layoutElement(headerNode, x + pad, cy, innerW, lc);
        if (hdr) {
          children.push(hdr);
          cy += hdr.rect.h + 10;
        }
      }
      for (const item of asArray(props.children)) {
        if (headerNode && isElementNode(item)) {
          const sameRef = item === headerNode;
          const sameStmt =
            Boolean(headerNode.statementId) && item.statementId === headerNode.statementId;
          const sameComp =
            Boolean(headerNode.componentId) && item.componentId === headerNode.componentId;
          const sameTitleHeader =
            item.typeName === 'CardHeader' &&
            item.props?.title !== undefined &&
            item.props.title === headerNode.props?.title;
          if (sameRef || sameStmt || sameComp || sameTitleHeader) {
            continue;
          }
        }
        const child = layoutElement(item, x + pad, cy, innerW, lc);
        if (child) {
          children.push(child);
          cy += child.rect.h + 8;
        }
      }
      const h = Math.max(36, cy - y + (children.length > 0 ? pad - 8 : pad));
      return { id, element: el, rect: { x, y, w, h }, children };
    }

    case 'CardHeader': {
      const title = asString(props.title, 'UNTITLED');
      const subtitle = asString(props.subtitle, '');
      const titleLines = wrapPixelText(lc.ctx, title, w - 80, 12, ff);
      const subLines = subtitle ? wrapPixelText(lc.ctx, subtitle, w - 20, 9, ff) : [];
      const h = titleLines.length * 18 + (subLines.length > 0 ? subLines.length * 14 + 4 : 0) + 6;
      return {
        id,
        element: el,
        rect: { x, y, w, h },
        children: [],
        wrappedLines: titleLines,
        extra: { subLines },
      };
    }

    case 'TextContent': {
      const text = asString(props.text, '');
      const variant = asString(props.variant, 'body');
      const fontSize = fontForVariant(variant);
      const lineHeight = fontSize + 6;
      const lines = wrapPixelText(lc.ctx, text, w - 4, fontSize, ff);
      const h = Math.max(lineHeight, lines.length * lineHeight);
      return { id, element: el, rect: { x, y, w, h }, children: [], wrappedLines: lines };
    }

    case 'Badge':
    case 'Tag': {
      const label = asString(props.label, '');
      const textW = measureTextWidth(lc.ctx, label, 9, ff);
      const bw = Math.min(w, Math.max(48, Math.round(textW + 18)));
      return { id, element: el, rect: { x, y, w: bw, h: 22 }, children: [] };
    }

    case 'Divider': {
      return { id, element: el, rect: { x, y, w, h: 16 }, children: [] };
    }

    case 'Callout': {
      const title = asString(props.title, '');
      const msg = asString(props.message, '');
      const lines = wrapPixelText(lc.ctx, msg, w - 28, 9, ff);
      const h = 28 + lines.length * 15 + (title ? 4 : 0);
      return { id, element: el, rect: { x, y, w, h }, children: [], wrappedLines: lines };
    }

    case 'StatCard': {
      const delta = asString(props.delta, '');
      const h = delta ? 64 : 52;
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'ProgressBar': {
      const hasLabel = Boolean(props.label) || props.showValue !== false;
      const h = hasLabel ? 36 : 22;
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'Gauge': {
      return { id, element: el, rect: { x, y, w, h: 120 }, children: [] };
    }

    case 'BarChart':
    case 'LineChart': {
      return { id, element: el, rect: { x, y, w, h: 168 }, children: [] };
    }

    case 'RadarChart': {
      return { id, element: el, rect: { x, y, w, h: 186 }, children: [] };
    }

    case 'Table': {
      const rows = asArray(props.rows);
      const caption = asString(props.caption, '');
      const headerH = 26;
      const rowH = 22;
      const capH = caption ? 20 : 0;
      const h = capH + headerH + Math.max(1, rows.length) * rowH + 8;
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'Button': {
      const label = asString(props.label, 'ACTION');
      const textW = measureTextWidth(lc.ctx, label, 10, ff);
      const bw = Math.min(w, Math.max(88, Math.round(textW + 26)));
      return { id, element: el, rect: { x, y, w: bw, h: 32 }, children: [] };
    }

    case 'Buttons': {
      const btns = asArray(props.buttons).filter(isElementNode);
      const layoutMode = asString(props.layout, 'row');
      const gap = 8;
      const children: LayoutNode[] = [];
      if (layoutMode === 'column') {
        let cy = y;
        for (const btn of btns) {
          const child = layoutElement(btn, x, cy, w, lc);
          if (child) {
            child.rect.w = Math.min(w, Math.max(child.rect.w, 160));
            children.push(child);
            cy += child.rect.h + gap;
          }
        }
        const h = children.length > 0 ? cy - y - gap : 0;
        return { id, element: el, rect: { x, y, w, h }, children };
      }
      // Wrapping row of buttons
      let cx = x;
      let cy = y;
      let rowH = 32;
      for (const btn of btns) {
        const child = layoutElement(btn, cx, cy, w, lc);
        if (!child) continue;
        if (cx > x && cx + child.rect.w > x + w) {
          cx = x;
          cy += rowH + gap;
          child.rect.x = cx;
          child.rect.y = cy;
        }
        children.push(child);
        cx += child.rect.w + gap;
        rowH = Math.max(rowH, child.rect.h);
      }
      const h = children.length > 0 ? cy - y + rowH : 0;
      return { id, element: el, rect: { x, y, w, h }, children };
    }

    case 'Slider': {
      return { id, element: el, rect: { x, y, w, h: 48 }, children: [] };
    }

    case 'Toggle': {
      return { id, element: el, rect: { x, y, w, h: props.hint ? 46 : 34 }, children: [] };
    }

    case 'Select': {
      return { id, element: el, rect: { x, y, w, h: 34 }, children: [] };
    }

    case 'Input': {
      const labelH = props.label ? 18 : 0;
      const extraRows = Math.max(0, asNumber(props.rows, 1) - 1);
      return { id, element: el, rect: { x, y, w, h: labelH + 34 + extraRows * 14 }, children: [] };
    }

    case 'ChoiceList': {
      const opts = asArray<Record<string, unknown>>(props.options);
      if (props.look === 'chips') {
        const chipRects = flowRects(
          opts.map((o) => measureTextWidth(lc.ctx, asString(o.label), 9, ff) + 24),
          w,
          26,
          6,
        );
        return { id, element: el, rect: { x, y, w, h: flowHeight(chipRects) }, children: [], extra: { chipRects } };
      }
      const itemH = props.look === 'cards' ? 46 : 40;
      const h = Math.max(36, opts.length * itemH + (opts.length > 0 ? (opts.length - 1) * 6 : 0));
      return { id, element: el, rect: { x, y, w, h }, children: [], extra: { itemH } };
    }

    case 'TagRow': {
      const tags = asArray<Record<string, unknown>>(props.tags);
      const tagRects = flowRects(
        tags.map((t) => Math.max(48, measureTextWidth(lc.ctx, asString(t.label), 9, ff) + 18)),
        w,
        22,
        6,
      );
      return { id, element: el, rect: { x, y, w, h: flowHeight(tagRects) }, children: [], extra: { tagRects } };
    }

    case 'PixelImage': {
      const caption = asString(props.caption);
      const frameH = Math.min(150, Math.max(64, Math.round(w * 0.5)));
      return { id, element: el, rect: { x, y, w, h: frameH + (caption ? 16 : 0) }, children: [] };
    }

    case 'ListRow': {
      return { id, element: el, rect: { x, y, w, h: props.subtitle ? 40 : 28 }, children: [] };
    }

    case 'KeyValueRow': {
      return { id, element: el, rect: { x, y, w, h: 22 }, children: [] };
    }

    case 'HorizontalBarChart': {
      const labels = asArray(props.labels).length;
      const series = Math.max(1, asArray(props.series).length);
      const groupH = props.stacked ? 18 : Math.max(18, series * 8 + 4);
      return { id, element: el, rect: { x, y, w, h: 10 + labels * groupH + (series > 1 ? 18 : 0) }, children: [] };
    }

    case 'PieChart': {
      return { id, element: el, rect: { x, y, w, h: props.semi ? 120 : 190 }, children: [] };
    }

    case 'RadialChart': {
      return { id, element: el, rect: { x, y, w, h: 190 }, children: [] };
    }

    case 'StackedBar': {
      return { id, element: el, rect: { x, y, w, h: 46 }, children: [] };
    }

    case 'ScatterChart': {
      return { id, element: el, rect: { x, y, w, h: 190 }, children: [] };
    }

    case 'Tabs': {
      const items = asArray<{ label?: string; content?: unknown }>(props.items);
      const tabKey = el.componentId || el.statementId || 'tabs';
      const defaultTab = asNumber(props.defaultTab, 0);
      const activeIdx = Math.min(
        Math.max(0, lc.inputState.tabs[tabKey] ?? defaultTab),
        Math.max(0, items.length - 1),
      );
      const tabBarH = 30;
      const children: LayoutNode[] = [];
      let contentH = 0;
      const activeItem = items[activeIdx];
      if (activeItem && isElementNode(activeItem.content)) {
        const child = layoutElement(activeItem.content, x + 6, y + tabBarH + 8, w - 12, lc);
        if (child) {
          children.push(child);
          contentH = child.rect.h + 14;
        }
      }
      return {
        id,
        element: el,
        rect: { x, y, w, h: tabBarH + Math.max(24, contentH) },
        children,
        extra: { tabKey, activeIdx },
      };
    }

    case 'Accordion': {
      const items = asArray<{ title?: string; content?: unknown; defaultOpen?: boolean }>(props.items);
      const accBase = el.componentId || el.statementId || 'accordion';
      const children: LayoutNode[] = [];
      const itemRects: Array<{ index: number; key: string; headerRect: Rect; open: boolean; title: string }> = [];
      let cy = y;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const itemKey = `${accBase}:${i}`;
        const open = lc.inputState.accordions[itemKey] ?? Boolean(item?.defaultOpen);
        const headerRect: Rect = { x, y: cy, w, h: 28 };
        itemRects.push({
          index: i,
          key: itemKey,
          headerRect,
          open,
          title: asString(item?.title, `Section ${i + 1}`),
        });
        cy += 28;
        if (open && item && isElementNode(item.content)) {
          const child = layoutElement(item.content, x + 8, cy + 6, w - 16, lc);
          if (child) {
            children.push(child);
            cy += child.rect.h + 12;
          }
        }
        cy += 6;
      }
      const h = Math.max(28, cy - y - 6);
      return {
        id,
        element: el,
        rect: { x, y, w, h },
        children,
        extra: { itemRects },
      };
    }

    case 'TarotHand': {
      const h = measureTarotHandHeight(lc.ctx, props as unknown as TarotHandProps, w, lc.theme);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'DiceTray': {
      const h = measureDiceTrayHeight(lc.ctx, props as unknown as DiceTrayProps, w, lc.theme);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'CoinFlip': {
      const h = measureCoinFlipHeight(lc.ctx, props as unknown as CoinFlipProps);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'SkullTrack': {
      const h = measureSkullTrackHeight(lc.ctx, props as unknown as SkullTrackProps, w, lc.theme);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'SlotBoard': {
      const h = measureSlotBoardHeight(lc.ctx, props as unknown as SlotBoardProps, w);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    case 'ChamberRack': {
      const h = measureChamberRackHeight(props as unknown as ChamberRackProps);
      return { id, element: el, rect: { x, y, w, h }, children: [] };
    }

    default: {
      // Graceful fallback for unknown components during streaming
      const text = JSON.stringify(props).slice(0, 120);
      const lines = wrapPixelText(lc.ctx, `[${el.typeName}] ${text}`, w - 12, 9, ff);
      return {
        id,
        element: el,
        rect: { x, y, w, h: 20 + lines.length * 14 },
        children: [],
        wrappedLines: lines,
      };
    }
  }
}

export function layoutTree(
  rootElement: ElementNode | null,
  availWidth: number,
  theme: ThemePalette,
  inputState: RendererInputState,
  ctx: CanvasRenderingContext2D | null = null,
): LayoutResult {
  if (!rootElement) {
    return { root: null, totalHeight: 0 };
  }
  const lc: LayoutContext = { ctx, theme, inputState, idCounter: 0 };
  const root = layoutElement(rootElement, 0, 0, availWidth, lc);
  return {
    root,
    totalHeight: root ? root.rect.h : 0,
  };
}
