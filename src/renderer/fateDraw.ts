import {
  drawFittedPixelText,
  drawNineSliceFrame,
  resolveTone,
  wrapPixelText,
} from './pixelDraw.ts';
import type {
  ChamberRackProps,
  CoinFlipProps,
  DiceTrayProps,
  HitBox,
  Rect,
  SkullTrackProps,
  SlotBoardProps,
  SlotItemSpec,
  TarotCardSpec,
  TarotHandProps,
  ThemePalette,
} from './types.ts';

const PIPS_D6: Record<number, Array<[number, number]>> = {
  1: [[0.5, 0.5]],
  2: [
    [0.26, 0.26],
    [0.74, 0.74],
  ],
  3: [
    [0.26, 0.26],
    [0.5, 0.5],
    [0.74, 0.74],
  ],
  4: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  5: [
    [0.26, 0.26],
    [0.74, 0.26],
    [0.5, 0.5],
    [0.26, 0.74],
    [0.74, 0.74],
  ],
  6: [
    [0.26, 0.22],
    [0.74, 0.22],
    [0.26, 0.5],
    [0.74, 0.5],
    [0.26, 0.78],
    [0.74, 0.78],
  ],
};

function drawTarotEmblem(
  ctx: CanvasRenderingContext2D,
  card: TarotCardSpec,
  cx: number,
  cy: number,
  color: string,
  reversed: boolean,
): void {
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  const flip = reversed ? -1 : 1;
  const key = `${card.numeral}:${card.id}`.toLowerCase();

  if (key.includes('sun') || key.includes('flame') || key.includes('ember')) {
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
    ctx.fillRect(cx - 1, cy - 10, 2, 3);
    ctx.fillRect(cx - 1, cy + 7, 2, 3);
    ctx.fillRect(cx - 10, cy - 1, 3, 2);
    ctx.fillRect(cx + 7, cy - 1, 3, 2);
  } else if (key.includes('buckler') || key.includes('fortress') || key.includes('shield')) {
    ctx.fillRect(cx - 6, cy - 8, 12, 9);
    ctx.fillRect(cx - 4, cy + 1, 8, 4);
    ctx.fillRect(cx - 2, cy + 5, 4, 3);
    ctx.fillStyle = '#090b16';
    ctx.fillRect(cx - 1, cy - 5, 2, 8);
    ctx.fillRect(cx - 3, cy - 3, 6, 2);
  } else if (key.includes('moon') || key.includes('shadow')) {
    ctx.fillRect(cx - 5, cy - 7, 8, 14);
    ctx.fillStyle = '#090b16';
    ctx.fillRect(cx - 2, cy - 5, 7, 10);
  } else if (key.includes('death') || key.includes('skull') || key.includes('tower')) {
    ctx.fillRect(cx - 6, cy - 6 * flip, 12, 9);
    ctx.fillRect(cx - 4, cy + 3 * flip, 8, 4);
    ctx.fillStyle = '#090b16';
    ctx.fillRect(cx - 4, cy - 3 * flip, 3, 3);
    ctx.fillRect(cx + 1, cy - 3 * flip, 3, 3);
  } else if (key.includes('wheel') || key.includes('coin') || key.includes('fool')) {
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 7, cy - 7, 14, 14);
    ctx.fillRect(cx - 2, cy - 2, 4, 4);
    ctx.fillRect(cx - 1, cy - 7, 2, 14);
    ctx.fillRect(cx - 7, cy - 1, 14, 2);
  } else {
    // Sword / Arcana diamond sigil
    ctx.fillRect(cx - 1, cy - 9 * flip, 2, 14);
    ctx.fillRect(cx - 5, cy + 2 * flip, 10, 2);
    ctx.fillRect(cx - 2, cy + 4 * flip, 4, 4);
  }
  ctx.restore();
}

function drawMiniSkullPixel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  theme: ThemePalette,
  state: 'cleared' | 'current' | 'locked',
): void {
  const s = Math.max(1, Math.floor(size / 8));
  const ox = Math.round(x);
  const oy = Math.round(y);
  const bone =
    state === 'cleared'
      ? theme.accent
      : state === 'current'
        ? theme.danger
        : theme.textMuted;
  const eye =
    state === 'cleared'
      ? theme.danger
      : state === 'current'
        ? theme.warning
        : theme.bg;

  ctx.save();
  if (state === 'locked') ctx.globalAlpha = 0.42;
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(ox, oy, s * 8, s * 8);
  ctx.fillStyle = bone;
  ctx.fillRect(ox + s, oy, s * 6, s * 6);
  ctx.fillRect(ox, oy + s, s * 8, s * 4);
  ctx.fillRect(ox + s * 2, oy + s * 6, s * 4, s * 2);
  ctx.fillStyle = eye;
  ctx.fillRect(ox + s * 2, oy + s * 2, s, s * 2);
  ctx.fillRect(ox + s * 5, oy + s * 2, s, s * 2);
  ctx.fillStyle = theme.borderOuter;
  ctx.fillRect(ox + s * 3, oy + s * 6, s, s * 2);
  ctx.fillRect(ox + s * 5, oy + s * 6, s, s * 2);
  ctx.restore();
}

function sanitizeCards(raw: unknown): TarotCardSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is TarotCardSpec => Boolean(c && typeof c === 'object'))
    .slice(0, 3);
}

function sanitizeDice(raw: unknown): Array<{ sides: number; value: number; locked: boolean; cursed: boolean; used: boolean }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      sides: typeof d.sides === 'number' && Number.isFinite(d.sides) ? d.sides : 6,
      value: typeof d.value === 'number' && Number.isFinite(d.value) ? d.value : 1,
      locked: Boolean(d.locked),
      cursed: Boolean(d.cursed),
      used: Boolean(d.used),
    }));
}

function sanitizeSlots(raw: unknown): SlotItemSpec[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((s): s is SlotItemSpec => Boolean(s && typeof s === 'object')).slice(0, 6);
}

function sanitizeCoins(raw: unknown): Array<{ face: 'heads' | 'tails' | 'edge'; label?: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === 'object'))
    .slice(0, 4)
    .map((c) => {
      const face = c.face === 'tails' || c.face === 'edge' ? c.face : 'heads';
      return {
        face,
        label: typeof c.label === 'string' ? c.label : undefined,
      };
    });
}

export function measureTarotHandHeight(
  ctx: CanvasRenderingContext2D | null,
  props: TarotHandProps,
  availWidth: number,
  theme: ThemePalette,
): number {
  const cards = sanitizeCards(props.cards);
  if (cards.length === 0) return 60;
  const titleH = props.title ? 20 : 0;
  const gap = 6;
  const stackedMobile = availWidth < 360 && cards.length >= 3;
  const cols = availWidth < 250 || stackedMobile ? 1 : cards.length;
  if (cols === 1) {
    const innerTextW = Math.max(80, availWidth - 58);
    let totalH = titleH;
    for (let i = 0; i < cards.length; i++) {
      const c = cards[i];
      const effLines = wrapPixelText(ctx, c.effect || '', innerTextW, 7, theme.fontFamily).slice(0, 2);
      const curseLines = c.curse ? wrapPixelText(ctx, c.curse, innerTextW, 7, theme.fontFamily).slice(0, 1) : [];
      const rowH = Math.max(66, 30 + effLines.length * 11 + curseLines.length * 11 + 8);
      totalH += rowH + (i < cards.length - 1 ? gap : 0);
    }
    return totalH + 4;
  }
  const cardW = Math.max(78, Math.floor((availWidth - gap * (cols - 1)) / cols));
  const innerTextW = Math.max(54, cardW - 12);

  let maxCardH = 122;
  for (const c of cards) {
    const effLines = wrapPixelText(ctx, c.effect || '', innerTextW, 7, theme.fontFamily);
    const curseLines = c.curse ? wrapPixelText(ctx, c.curse, innerTextW, 7, theme.fontFamily) : [];
    const needed = 64 + effLines.slice(0, 3).length * 11 + curseLines.slice(0, 2).length * 11 + 10;
    if (needed > maxCardH) maxCardH = needed;
  }
  const rows = Math.ceil(cards.length / cols);
  return titleH + rows * maxCardH + Math.max(0, rows - 1) * gap + 4;
}

export function drawTarotHand(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: TarotHandProps,
  theme: ThemePalette,
  hitBoxes: HitBox[],
  hoveredId: string | null,
  focusedId: string | null,
  nodeId: string,
): void {
  const cards = sanitizeCards(props.cards);
  let cy = rect.y;
  if (props.title) {
    drawFittedPixelText(
      ctx,
      props.title,
      rect.x,
      cy + 2,
      rect.w,
      theme.accent,
      9,
      7,
      theme.fontFamily,
    );
    cy += 20;
  }
  if (cards.length === 0) return;

  const gap = 6;
  const stackedMobile = rect.w < 360 && cards.length >= 3;
  const cols = rect.w < 250 || stackedMobile ? 1 : cards.length;
  if (cols === 1) {
    const innerTextW = Math.max(80, rect.w - 58);
    let rowY = cy;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i];
      const effLines = wrapPixelText(ctx, card.effect || '', innerTextW, 7, theme.fontFamily).slice(0, 2);
      const curseLines = card.curse ? wrapPixelText(ctx, card.curse, innerTextW, 7, theme.fontFamily).slice(0, 1) : [];
      const rowH = Math.max(66, 30 + effLines.length * 11 + curseLines.length * 11 + 8);
      const cardRect: Rect = { x: rect.x, y: rowY, w: rect.w, h: rowH };
      const boxId = `tarot:${nodeId}:${card.id || i}`;
      const isSelected = Boolean(props.selectedId && props.selectedId === card.id);
      const active = hoveredId === boxId || focusedId === boxId || isSelected;
      const toneColor = card.reversed ? theme.danger : resolveTone(theme, card.tone ?? 'accent');

      drawNineSliceFrame(ctx, cardRect, theme, {
        bg: card.reversed ? '#1d1024' : theme.panelBgAlt,
        borderColor: active ? theme.borderHighlight : toneColor,
        highlighted: active,
        shadow: true,
        borderWidth: 2,
      });
      drawTarotEmblem(ctx, card, Math.round(rect.x + 24), Math.round(rowY + rowH / 2), toneColor, Boolean(card.reversed));
      drawFittedPixelText(
        ctx,
        `${card.numeral || 'I'} • ${card.name || 'ARCANA'}`,
        rect.x + 48,
        rowY + 8,
        Math.max(60, innerTextW - (card.reversed ? 36 : 0)),
        theme.text,
        8,
        6,
        theme.fontFamily,
      );
      if (card.reversed) {
        drawFittedPixelText(
          ctx,
          'REV',
          rect.x + rect.w - 8,
          rowY + 8,
          32,
          theme.danger,
          7,
          6,
          theme.fontFamily,
          'right',
        );
      }
      let ty = rowY + 24;
      for (const line of effLines) {
        drawFittedPixelText(ctx, line, rect.x + 48, ty, innerTextW, theme.success, 7, 6, theme.fontFamily);
        ty += 11;
      }
      for (const line of curseLines) {
        drawFittedPixelText(ctx, line, rect.x + 48, ty, innerTextW, theme.danger, 7, 6, theme.fontFamily);
        ty += 11;
      }
      hitBoxes.push({
        id: boxId,
        kind: 'tarot',
        rect: cardRect,
        label: card.name || `Card ${i + 1}`,
        action: card.action,
        meta: { cardId: card.id, reversed: Boolean(card.reversed) },
      });
      rowY += rowH + gap;
    }
    return;
  }

  const cardW = Math.max(78, Math.floor((rect.w - gap * (cols - 1)) / cols));
  const innerTextW = Math.max(54, cardW - 12);
  const rows = Math.ceil(cards.length / cols);
  const availCardsH = Math.max(122, rect.y + rect.h - cy - Math.max(0, rows - 1) * gap - 4);
  const cardH = Math.floor(availCardsH / rows);

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const cx = rect.x + col * (cardW + gap);
    const cardY = cy + row * (cardH + gap);
    const cardRect: Rect = { x: cx, y: cardY, w: cardW, h: cardH };
    const boxId = `tarot:${nodeId}:${card.id || i}`;
    const isSelected = Boolean(props.selectedId && props.selectedId === card.id);
    const active = hoveredId === boxId || focusedId === boxId || isSelected;
    const toneColor = card.reversed ? theme.danger : resolveTone(theme, card.tone ?? 'accent');

    drawNineSliceFrame(ctx, cardRect, theme, {
      bg: card.reversed ? '#1d1024' : theme.panelBgAlt,
      borderColor: active ? theme.borderHighlight : toneColor,
      highlighted: active,
      shadow: true,
      borderWidth: 2,
    });

    // Roman numeral top-left & optional REV tag top-right
    drawFittedPixelText(
      ctx,
      card.numeral || 'I',
      cx + 7,
      cardY + 7,
      Math.max(22, Math.floor(innerTextW * 0.5)),
      toneColor,
      8,
      6,
      theme.fontFamily,
    );
    if (card.reversed) {
      drawFittedPixelText(
        ctx,
        'REV',
        cx + cardW - 7,
        cardY + 7,
        30,
        theme.danger,
        7,
        6,
        theme.fontFamily,
        'right',
      );
    }

    // Center pixel emblem
    drawTarotEmblem(ctx, card, Math.round(cx + cardW / 2), Math.round(cardY + 29), toneColor, Boolean(card.reversed));

    // Card Name
    drawFittedPixelText(
      ctx,
      card.name || 'ARCANA',
      cx + cardW / 2,
      cardY + 46,
      innerTextW,
      theme.text,
      8,
      6,
      theme.fontFamily,
      'center',
    );

    // Effect lines
    let ty = cardY + 61;
    const effLines = wrapPixelText(ctx, card.effect || '', innerTextW, 7, theme.fontFamily).slice(0, 3);
    for (const line of effLines) {
      if (ty + 10 > cardY + cardH - 6) break;
      drawFittedPixelText(ctx, line, cx + cardW / 2, ty, innerTextW, theme.success, 7, 6, theme.fontFamily, 'center');
      ty += 11;
    }

    // Curse lines
    if (card.curse) {
      const curseLines = wrapPixelText(ctx, card.curse, innerTextW, 7, theme.fontFamily).slice(0, 2);
      for (const line of curseLines) {
        if (ty + 10 > cardY + cardH - 6) break;
        drawFittedPixelText(ctx, line, cx + cardW / 2, ty, innerTextW, theme.danger, 7, 6, theme.fontFamily, 'center');
        ty += 11;
      }
    }

    hitBoxes.push({
      id: boxId,
      kind: 'tarot',
      rect: cardRect,
      label: card.name || `Card ${i + 1}`,
      action: card.action,
      meta: { cardId: card.id, reversed: Boolean(card.reversed) },
    });
  }
}

export function measureDiceTrayHeight(
  ctx: CanvasRenderingContext2D | null,
  props: DiceTrayProps,
  availWidth: number,
  theme: ThemePalette,
): number {
  const dice = sanitizeDice(props.dice);
  const innerW = Math.max(80, availWidth - 20);
  const dieSize = 36;
  const gap = 8;
  const perRow = Math.max(1, Math.floor((innerW + gap) / (dieSize + gap)));
  const rows = Math.max(1, Math.ceil(Math.max(1, dice.length) / perRow));
  const hintLines = props.hint ? wrapPixelText(ctx, props.hint, innerW, 7, theme.fontFamily).slice(0, 2) : [];
  const hintH = hintLines.length > 0 ? hintLines.length * 11 + 4 : 0;
  const btnH = props.rollAction ? 34 : 0;
  return 34 + rows * (dieSize + 12) + hintH + btnH + 8;
}

export function drawDiceTray(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: DiceTrayProps,
  theme: ThemePalette,
  hitBoxes: HitBox[],
  hoveredId: string | null,
  focusedId: string | null,
  nodeId: string,
): void {
  drawNineSliceFrame(ctx, rect, theme, {
    bg: theme.panelBgAlt,
    borderColor: theme.borderInner,
    shadow: false,
    borderWidth: 1,
  });

  const dice = sanitizeDice(props.dice);
  const sum = dice.reduce((acc, d) => acc + (Number.isFinite(d.value) ? d.value : 0), 0);
  const innerX = rect.x + 10;
  const innerW = Math.max(60, rect.w - 20);
  const hasTarget = typeof props.target === 'number' && Number.isFinite(props.target) && props.target > 0;
  const sumLabel = hasTarget ? `SUM ${sum} / ${props.target}+` : `SUM ${sum}`;
  const sumW = Math.min(Math.round(innerW * 0.48), 130);
  const labelW = Math.max(50, innerW - sumW - 8);

  drawFittedPixelText(
    ctx,
    props.label || 'FATE DICE',
    innerX,
    rect.y + 9,
    labelW,
    theme.accent,
    9,
    6,
    theme.fontFamily,
  );
  const targetMet = hasTarget ? sum >= (props.target as number) : true;
  drawFittedPixelText(
    ctx,
    sumLabel,
    rect.x + rect.w - 10,
    rect.y + 9,
    sumW,
    targetMet ? theme.success : theme.warning,
    8,
    6,
    theme.fontFamily,
    'right',
  );

  const dieSize = 36;
  const gap = 8;
  const perRow = Math.max(1, Math.floor((innerW + gap) / (dieSize + gap)));
  let cy = rect.y + 30;

  const selectMode = typeof props.selectedIndex === 'number' && Number.isFinite(props.selectedIndex);
  const selectedIndex = selectMode ? Math.round(props.selectedIndex as number) : -1;

  for (let i = 0; i < dice.length; i++) {
    const die = dice[i];
    const row = Math.floor(i / perRow);
    const col = i % perRow;
    const dx = innerX + col * (dieSize + gap);
    const dy = cy + row * (dieSize + 12);
    const dieRect: Rect = { x: dx, y: dy, w: dieSize, h: dieSize };
    const boxId = `dice:${nodeId}:die:${i}`;
    const isSel = selectMode && selectedIndex === i && !die.used;
    const active = !die.used && (hoveredId === boxId || focusedId === boxId || isSel);

    const border = die.used
      ? theme.borderOuter
      : isSel
        ? theme.borderHighlight
        : die.locked
          ? theme.accent
          : die.cursed
            ? theme.danger
            : active
              ? theme.borderHighlight
              : theme.info;
    ctx.save();
    if (die.used) ctx.globalAlpha = 0.68;
    drawNineSliceFrame(ctx, dieRect, theme, {
      bg: die.cursed ? '#220b1e' : die.locked || isSel ? '#241e09' : theme.panelBg,
      borderColor: border,
      highlighted: active || Boolean(die.locked) || isSel,
      shadow: false,
      borderWidth: 2,
    });

    const sides = Math.max(2, Math.round(die.sides || 6));
    const val = Math.max(1, Math.round(die.value || 1));
    const faceColor = die.cursed ? (die.used ? '#ff8fa3' : theme.danger) : theme.text;
    if (sides === 6 && val >= 1 && val <= 6) {
      const pips = PIPS_D6[val] ?? PIPS_D6[1];
      ctx.fillStyle = faceColor;
      for (const [px, py] of pips) {
        ctx.fillRect(Math.round(dx + px * dieSize) - 2, Math.round(dy + py * dieSize) - 2, 4, 4);
      }
    } else {
      drawFittedPixelText(
        ctx,
        String(val),
        dx + dieSize / 2,
        dy + 11,
        dieSize - 10,
        faceColor,
        11,
        7,
        theme.fontFamily,
        'center',
      );
    }

    const tag = die.used ? 'USED' : isSel ? 'SEL' : die.locked ? 'LOCK' : die.cursed ? `!d${sides}` : `d${sides}`;
    drawFittedPixelText(
      ctx,
      tag,
      dx + dieSize / 2,
      dy + dieSize + 2,
      dieSize + 4,
      die.used ? theme.text : isSel || die.locked ? theme.accent : die.cursed ? theme.danger : theme.textMuted,
      6,
      6,
      theme.fontFamily,
      'center',
    );
    ctx.restore();

    if (!die.used) {
      hitBoxes.push({
        id: boxId,
        kind: 'dice',
        rect: dieRect,
        label: selectMode ? `Select Die ${i + 1}` : `Toggle Lock Die ${i + 1}`,
        action: {
          steps: [
            {
              type: 'custom_action',
              name: 'GameAction',
              params: selectMode
                ? { verb: 'dice_select', target: String(i), payload: String(val) }
                : { verb: 'dice_toggle_lock', target: String(i), payload: String(Boolean(die.locked)) },
            },
          ],
        },
        meta: { role: 'die', index: i, locked: Boolean(die.locked) },
      });
    }
  }

  const rows = Math.max(1, Math.ceil(Math.max(1, dice.length) / perRow));
  cy += rows * (dieSize + 12) + 2;

  if (props.hint) {
    const hintLines = wrapPixelText(ctx, props.hint, innerW, 7, theme.fontFamily).slice(0, 2);
    for (const line of hintLines) {
      drawFittedPixelText(ctx, line, innerX, cy, innerW, theme.textMuted, 7, 6, theme.fontFamily);
      cy += 11;
    }
    cy += 3;
  }

  if (props.rollAction) {
    const rollId = `dice:${nodeId}:roll`;
    const rollActive = hoveredId === rollId || focusedId === rollId;
    const btnRect: Rect = { x: innerX, y: cy, w: innerW, h: 28 };
    drawNineSliceFrame(ctx, btnRect, theme, {
      bg: theme.accent,
      borderColor: rollActive ? theme.borderHighlight : theme.borderInner,
      highlighted: rollActive,
      shadow: true,
      borderWidth: 2,
    });
    drawFittedPixelText(
      ctx,
      rollActive ? '> ROLL DICE POOL' : 'ROLL DICE POOL',
      btnRect.x + btnRect.w / 2,
      btnRect.y + 9,
      btnRect.w - 16,
      theme.accentText,
      9,
      7,
      theme.fontFamily,
      'center',
    );
    hitBoxes.push({
      id: rollId,
      kind: 'dice',
      rect: btnRect,
      label: 'ROLL DICE POOL',
      action: props.rollAction,
      meta: { role: 'roll' },
    });
  }
}

export function measureCoinFlipHeight(
  _ctx: CanvasRenderingContext2D | null,
  props: CoinFlipProps,
): number {
  const hasStakes = Boolean(props.headsReward || props.tailsRisk);
  const btnH = props.flipAction ? 32 : 0;
  return 82 + (hasStakes ? 28 : 0) + btnH + 10;
}

export function drawCoinFlip(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: CoinFlipProps,
  theme: ThemePalette,
  hitBoxes: HitBox[],
  hoveredId: string | null,
  focusedId: string | null,
  nodeId: string,
  nowMs: number,
): void {
  drawNineSliceFrame(ctx, rect, theme, {
    bg: theme.panelBgAlt,
    borderColor: theme.borderInner,
    shadow: false,
    borderWidth: 1,
  });

  const innerX = rect.x + 10;
  const innerW = Math.max(60, rect.w - 20);
  const streak = Number.isFinite(props.streak) ? Math.max(0, Math.round(props.streak as number)) : 0;
  const streakText = streak > 0 ? `STREAK x${streak}` : '50/50 + EDGE';
  const badgeW = Math.min(Math.round(innerW * 0.42), 110);

  drawFittedPixelText(
    ctx,
    props.label || 'FATE COIN FLIP',
    innerX,
    rect.y + 9,
    Math.max(50, innerW - badgeW - 8),
    theme.accent,
    9,
    6,
    theme.fontFamily,
  );
  drawFittedPixelText(
    ctx,
    streakText,
    rect.x + rect.w - 10,
    rect.y + 9,
    badgeW,
    streak > 0 ? theme.success : theme.textMuted,
    7,
    6,
    theme.fontFamily,
    'right',
  );

  const parsedCoins = sanitizeCoins(props.coins);
  const coins = parsedCoins.length > 0 ? parsedCoins : [{ face: 'heads' as const, label: 'CROWN' }];
  const coinSize = 36;
  const gap = 12;
  const totalW = coins.length * coinSize + (coins.length - 1) * gap;
  const startX = Math.round(rect.x + (rect.w - totalW) / 2);
  const coinY = rect.y + 28;

  for (let i = 0; i < coins.length; i++) {
    const c = coins[i];
    const cx = startX + i * (coinSize + gap);
    const pulse = Math.round(Math.sin(nowMs / 320 + i) * 1.5);
    const r = coinSize / 2;
    const midX = cx + r;
    const midY = coinY + r + pulse;

    const rimColor =
      c.face === 'edge' ? theme.info : c.face === 'heads' ? theme.accent : theme.danger;
    const coreColor =
      c.face === 'edge' ? '#0e2838' : c.face === 'heads' ? '#523b08' : '#3a0e18';

    ctx.fillStyle = theme.borderOuter;
    ctx.fillRect(midX - 16, midY - 16, 32, 32);
    ctx.fillStyle = rimColor;
    ctx.fillRect(midX - 14, midY - 14, 28, 28);
    ctx.fillStyle = coreColor;
    ctx.fillRect(midX - 11, midY - 11, 22, 22);

    // Inner emblem
    ctx.fillStyle = rimColor;
    if (c.face === 'edge') {
      ctx.fillRect(midX - 2, midY - 9, 4, 18);
    } else if (c.face === 'heads') {
      // Crown pixels
      ctx.fillRect(midX - 7, midY + 2, 14, 4);
      ctx.fillRect(midX - 7, midY - 5, 3, 7);
      ctx.fillRect(midX - 1, midY - 7, 3, 9);
      ctx.fillRect(midX + 4, midY - 5, 3, 7);
    } else {
      // Crossed X mark
      ctx.fillRect(midX - 6, midY - 6, 4, 4);
      ctx.fillRect(midX + 2, midY - 6, 4, 4);
      ctx.fillRect(midX - 2, midY - 2, 4, 4);
      ctx.fillRect(midX - 6, midY + 2, 4, 4);
      ctx.fillRect(midX + 2, midY + 2, 4, 4);
    }

    const faceLbl = c.label || c.face.toUpperCase();
    drawFittedPixelText(
      ctx,
      faceLbl,
      midX,
      coinY + coinSize + 4,
      coinSize + 8,
      rimColor,
      6,
      6,
      theme.fontFamily,
      'center',
    );
  }

  let cy = coinY + coinSize + 18;
  if (props.headsReward || props.tailsRisk) {
    const halfW = Math.floor((innerW - 8) / 2);
    if (props.headsReward) {
      drawFittedPixelText(ctx, `WIN: ${props.headsReward}`, innerX, cy, halfW, theme.success, 7, 6, theme.fontFamily);
    }
    if (props.tailsRisk) {
      drawFittedPixelText(
        ctx,
        `RISK: ${props.tailsRisk}`,
        rect.x + rect.w - 10,
        cy,
        halfW,
        theme.danger,
        7,
        6,
        theme.fontFamily,
        'right',
      );
    }
    cy += 20;
  }

  if (props.flipAction) {
    const flipId = `coin:${nodeId}:flip`;
    const active = hoveredId === flipId || focusedId === flipId;
    const btnRect: Rect = { x: innerX, y: cy, w: innerW, h: 28 };
    drawNineSliceFrame(ctx, btnRect, theme, {
      bg: theme.info,
      borderColor: active ? theme.borderHighlight : theme.borderInner,
      highlighted: active,
      shadow: true,
      borderWidth: 2,
    });
    drawFittedPixelText(
      ctx,
      active ? '> FLIP FATE COINS' : 'FLIP FATE COINS',
      btnRect.x + btnRect.w / 2,
      btnRect.y + 9,
      btnRect.w - 16,
      theme.accentText,
      9,
      7,
      theme.fontFamily,
      'center',
    );
    hitBoxes.push({
      id: flipId,
      kind: 'coin',
      rect: btnRect,
      label: 'FLIP FATE COINS',
      action: props.flipAction,
      meta: { role: 'flip' },
    });
  }
}

export function measureSkullTrackHeight(
  ctx: CanvasRenderingContext2D | null,
  props: SkullTrackProps,
  availWidth: number,
  theme: ThemePalette,
): number {
  const innerW = Math.max(60, availWidth - 20);
  const twistLines = props.ruleTwist ? wrapPixelText(ctx, props.ruleTwist, innerW, 7, theme.fontFamily).slice(0, 3) : [];
  const twistH = twistLines.length > 0 ? twistLines.length * 11 + 6 : 0;
  const hasBtns = Boolean(props.pushAction || props.cashoutAction);
  return 68 + twistH + (hasBtns ? 34 : 0) + 8;
}

export function drawSkullTrack(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: SkullTrackProps,
  theme: ThemePalette,
  hitBoxes: HitBox[],
  hoveredId: string | null,
  focusedId: string | null,
  nodeId: string,
): void {
  drawNineSliceFrame(ctx, rect, theme, {
    bg: '#160d1e',
    borderColor: theme.danger,
    shadow: false,
    borderWidth: 2,
  });

  const maxSkulls = Math.max(1, Math.min(8, Math.round(props.maxSkulls || 5)));
  const skulls = Math.max(0, Math.min(maxSkulls, Math.round(props.skulls || 0)));
  const innerX = rect.x + 10;
  const innerW = Math.max(60, rect.w - 20);
  const countBadgeW = 54;

  drawFittedPixelText(
    ctx,
    props.checkpointTitle || 'SKULL CHECKPOINT',
    innerX,
    rect.y + 9,
    Math.max(60, innerW - countBadgeW - 8),
    theme.warning,
    9,
    6,
    theme.fontFamily,
  );
  drawFittedPixelText(
    ctx,
    `${skulls}/${maxSkulls}`,
    rect.x + rect.w - 10,
    rect.y + 9,
    countBadgeW,
    skulls > 0 ? theme.danger : theme.textMuted,
    9,
    7,
    theme.fontFamily,
    'right',
  );

  // Skull row
  const skullSize = 24;
  const gap = Math.max(6, Math.min(14, Math.floor((innerW - maxSkulls * skullSize) / Math.max(1, maxSkulls - 1))));
  const rowW = maxSkulls * skullSize + (maxSkulls - 1) * gap;
  const startX = Math.round(rect.x + (rect.w - rowW) / 2);
  const rowY = rect.y + 28;

  for (let i = 0; i < maxSkulls; i++) {
    const sx = startX + i * (skullSize + gap);
    const state = i < skulls ? 'cleared' : i === skulls ? 'current' : 'locked';
    drawMiniSkullPixel(ctx, sx, rowY, skullSize, theme, state);
  }

  let cy = rowY + skullSize + 8;
  if (props.ruleTwist) {
    const lines = wrapPixelText(ctx, props.ruleTwist, innerW, 7, theme.fontFamily).slice(0, 3);
    for (const line of lines) {
      drawFittedPixelText(ctx, line, innerX, cy, innerW, theme.text, 7, 6, theme.fontFamily);
      cy += 11;
    }
    cy += 6;
  }

  if (props.pushAction || props.cashoutAction) {
    const btnCount = (props.pushAction ? 1 : 0) + (props.cashoutAction ? 1 : 0);
    const btnGap = 8;
    const btnW = btnCount === 2 ? Math.floor((innerW - btnGap) / 2) : innerW;
    let bx = innerX;

    if (props.pushAction) {
      const pushId = `skull:${nodeId}:push`;
      const active = hoveredId === pushId || focusedId === pushId;
      const btnRect: Rect = { x: bx, y: cy, w: btnW, h: 28 };
      drawNineSliceFrame(ctx, btnRect, theme, {
        bg: theme.danger,
        borderColor: active ? theme.borderHighlight : theme.borderInner,
        highlighted: active,
        shadow: true,
        borderWidth: 2,
      });
      drawFittedPixelText(
        ctx,
        skulls >= maxSkulls ? 'OVERCHARGE SKULL' : 'PUSH SKULL (+1)',
        btnRect.x + btnRect.w / 2,
        btnRect.y + 9,
        btnRect.w - 12,
        theme.accentText,
        8,
        6,
        theme.fontFamily,
        'center',
      );
      hitBoxes.push({
        id: pushId,
        kind: 'skull',
        rect: btnRect,
        label: 'PUSH SKULL',
        action: props.pushAction,
        meta: { role: 'push' },
      });
      bx += btnW + btnGap;
    }

    if (props.cashoutAction) {
      const cashId = `skull:${nodeId}:cashout`;
      const active = hoveredId === cashId || focusedId === cashId;
      const btnRect: Rect = { x: bx, y: cy, w: btnW, h: 28 };
      drawNineSliceFrame(ctx, btnRect, theme, {
        bg: theme.panelBg,
        borderColor: active ? theme.borderHighlight : theme.success,
        highlighted: active,
        shadow: true,
        borderWidth: 2,
      });
      drawFittedPixelText(
        ctx,
        'CASH OUT',
        btnRect.x + btnRect.w / 2,
        btnRect.y + 9,
        btnRect.w - 12,
        theme.success,
        8,
        6,
        theme.fontFamily,
        'center',
      );
      hitBoxes.push({
        id: cashId,
        kind: 'skull',
        rect: btnRect,
        label: 'CASH OUT',
        action: props.cashoutAction,
        meta: { role: 'cashout' },
      });
    }
  }
}

export function measureSlotBoardHeight(
  _ctx: CanvasRenderingContext2D | null,
  props: SlotBoardProps,
  availWidth: number,
): number {
  const slots = sanitizeSlots(props.slots);
  if (slots.length === 0) return 54;
  const cols = availWidth < 220 ? 1 : 2;
  const rows = Math.ceil(slots.length / cols);
  const titleH = props.title || props.selectedDieLabel ? 22 : 0;
  return titleH + rows * 62 + Math.max(0, rows - 1) * 8 + 8;
}

export function drawSlotBoard(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: SlotBoardProps,
  theme: ThemePalette,
  hitBoxes: HitBox[],
  hoveredId: string | null,
  focusedId: string | null,
  nodeId: string,
): void {
  const slots = sanitizeSlots(props.slots);
  let cy = rect.y;
  if (props.title || props.selectedDieLabel) {
    const rightW = props.selectedDieLabel ? Math.min(130, Math.round(rect.w * 0.48)) : 0;
    const leftW = Math.max(60, rect.w - rightW - 8);
    if (props.title) {
      drawFittedPixelText(ctx, props.title, rect.x, cy + 2, leftW, theme.accent, 8, 6, theme.fontFamily);
    }
    if (props.selectedDieLabel) {
      drawFittedPixelText(
        ctx,
        props.selectedDieLabel,
        rect.x + rect.w,
        cy + 2,
        rightW,
        theme.info,
        7,
        6,
        theme.fontFamily,
        'right',
      );
    }
    cy += 22;
  }

  if (slots.length === 0) return;
  const gap = 8;
  const cols = rect.w < 220 ? 1 : 2;
  const slotW = Math.floor((rect.w - gap * (cols - 1)) / cols);
  const slotH = 62;

  for (let i = 0; i < slots.length; i++) {
    const slot = slots[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const sx = rect.x + col * (slotW + gap);
    const sy = cy + row * (slotH + gap);
    const sRect: Rect = { x: sx, y: sy, w: slotW, h: slotH };
    const boxId = `slot:${nodeId}:${slot.id || i}`;
    const blocked = Boolean(slot.used || slot.locked);
    const playable = !blocked && Boolean(slot.highlighted);
    const active = !blocked && (hoveredId === boxId || focusedId === boxId);
    const borderColor = blocked
      ? theme.borderOuter
      : playable
        ? theme.borderHighlight
        : '#27304d';

    ctx.save();
    if (blocked) ctx.globalAlpha = 0.52;
    drawNineSliceFrame(ctx, sRect, theme, {
      bg: blocked ? '#070910' : playable ? '#162a26' : '#0b0e18',
      borderColor,
      highlighted: active || playable,
      shadow: playable,
      borderWidth: 2,
    });

    const innerW = Math.max(40, slotW - 14);
    const ruleW = Math.min(54, Math.floor(innerW * 0.42));
    drawFittedPixelText(
      ctx,
      slot.name || 'SLOT',
      sx + 7,
      sy + 7,
      Math.max(32, innerW - ruleW - 4),
      playable ? theme.text : '#6d779c',
      8,
      6,
      theme.fontFamily,
    );
    drawFittedPixelText(
      ctx,
      slot.rule || 'ANY',
      sx + slotW - 7,
      sy + 7,
      ruleW,
      playable ? theme.accent : '#596387',
      7,
      6,
      theme.fontFamily,
      'right',
    );
    drawFittedPixelText(
      ctx,
      slot.formula || '',
      sx + 7,
      sy + 23,
      innerW,
      playable ? theme.success : '#535d80',
      7,
      6,
      theme.fontFamily,
    );

    if (playable) {
      const pillRect: Rect = { x: sx + 6, y: sy + 39, w: slotW - 12, h: 16 };
      const pillBg =
        slot.tone === 'danger'
          ? theme.warning
          : theme.id === 'crt'
            ? theme.borderHighlight
            : theme.accent;
      const pillFg = theme.id === 'nes' ? '#fcfcfc' : '#090b16';
      ctx.fillStyle = pillBg;
      ctx.fillRect(pillRect.x, pillRect.y, pillRect.w, pillRect.h);
      drawFittedPixelText(
        ctx,
        slot.pill || '> TAP TO PLAY',
        pillRect.x + pillRect.w / 2,
        pillRect.y + 4,
        pillRect.w - 8,
        pillFg,
        7,
        6,
        theme.fontFamily,
        'center',
      );
    } else {
      const mutedStatus = slot.used
        ? 'DONE'
        : slot.locked
          ? 'LOCKED'
          : `NEEDS ${slot.rule || 'MATCH'}`;
      drawFittedPixelText(
        ctx,
        mutedStatus,
        sx + 7,
        sy + 42,
        innerW,
        '#5d678c',
        6,
        6,
        theme.fontFamily,
      );
    }
    ctx.restore();

    if (!blocked && slot.action) {
      hitBoxes.push({
        id: boxId,
        kind: 'slot',
        rect: sRect,
        label: slot.name || `Slot ${i + 1}`,
        action: slot.action,
        meta: { slotId: slot.id },
      });
    }
  }
}

export function measureChamberRackHeight(props: ChamberRackProps): number {
  return props.subtitle ? 74 : 58;
}

export function drawChamberRack(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  props: ChamberRackProps,
  theme: ThemePalette,
): void {
  drawNineSliceFrame(ctx, rect, theme, {
    bg: '#130e1c',
    borderColor: theme.danger,
    shadow: false,
    borderWidth: 2,
  });

  const liveCount = Math.max(0, Math.round(props.liveCount || 0));
  const blankCount = Math.max(0, Math.round(props.blankCount || 0));
  const innerX = rect.x + 10;
  const innerW = Math.max(60, rect.w - 20);
  const threatW = typeof props.threatDmg === 'number' ? Math.min(115, Math.round(innerW * 0.44)) : 0;

  drawFittedPixelText(
    ctx,
    props.title || 'CHAMBER RACK',
    innerX,
    rect.y + 8,
    Math.max(50, innerW - threatW - 6),
    theme.warning,
    8,
    6,
    theme.fontFamily,
  );
  if (typeof props.threatDmg === 'number') {
    drawFittedPixelText(
      ctx,
      `LIVE HIT ${props.threatDmg}`,
      rect.x + rect.w - 10,
      rect.y + 8,
      threatW,
      theme.danger,
      7,
      6,
      theme.fontFamily,
      'right',
    );
  }

  // Shell count strip (unpeeked shells render neutrally so unknown cylinder order stays honest)
  const total = Math.max(1, Math.min(8, liveCount + blankCount));
  const shellW = 14;
  const shellH = 18;
  const gap = 6;
  let sx = innerX;
  const sy = rect.y + 26;
  for (let i = 0; i < total; i++) {
    const isFirstPeeked = i === 0 && (props.nextPeek === 'live' || props.nextPeek === 'blank');
    const fillOuter = isFirstPeeked
      ? props.nextPeek === 'live'
        ? theme.danger
        : theme.accent
      : theme.textMuted;
    const fillInner = isFirstPeeked
      ? props.nextPeek === 'live'
        ? '#5e0a18'
        : '#3a2d08'
      : theme.panelBgAlt;
    ctx.fillStyle = theme.borderOuter;
    ctx.fillRect(sx, sy, shellW, shellH);
    ctx.fillStyle = fillOuter;
    ctx.fillRect(sx + 2, sy + 2, shellW - 4, shellH - 4);
    ctx.fillStyle = fillInner;
    ctx.fillRect(sx + 4, sy + 5, shellW - 8, shellH - 9);
    if (!isFirstPeeked) {
      ctx.fillStyle = theme.text;
      ctx.fillRect(sx + 6, sy + 7, 2, 4);
    }
    sx += shellW + gap;
  }

  const summary = props.nextPeek
    ? `PEEK: ${props.nextPeek.toUpperCase()} (${liveCount}L/${blankCount}B)`
    : `${liveCount} LIVE • ${blankCount} BLANK`;
  const textX = Math.min(rect.x + rect.w - 10, sx + 4);
  const availSummaryW = Math.max(40, rect.x + rect.w - 10 - textX);
  drawFittedPixelText(
    ctx,
    summary,
    rect.x + rect.w - 10,
    sy + 5,
    availSummaryW,
    props.nextPeek === 'live' ? theme.danger : props.nextPeek === 'blank' ? theme.success : theme.text,
    7,
    6,
    theme.fontFamily,
    'right',
  );

  if (props.subtitle) {
    const isDangerStance = /^(SPIKE|MIRROR|BREACH|ANTI-EVEN|SIPHON|FIREWALL)/.test(props.subtitle);
    drawFittedPixelText(
      ctx,
      props.subtitle,
      innerX,
      rect.y + 52,
      innerW,
      isDangerStance ? theme.danger : theme.textMuted,
      7,
      6,
      theme.fontFamily,
    );
  }
}
