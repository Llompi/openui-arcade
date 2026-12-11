import { describe, expect, it, vi } from 'vitest';
import {
  drawBarChart,
  drawGauge,
  drawLineChart,
  drawProgressBar,
  drawRadarChart,
  resolveToneColor,
} from '../charts.ts';
import { THEMES } from '../themes.ts';
import type { Rect } from '../types.ts';

function createMockCtx(): { ctx: CanvasRenderingContext2D; calls: string[] } {
  const calls: string[] = [];
  const rec = (name: string) =>
    vi.fn((..._args: unknown[]) => {
      calls.push(name);
    });
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    globalAlpha: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'top',
    save: rec('save'),
    restore: rec('restore'),
    beginPath: rec('beginPath'),
    closePath: rec('closePath'),
    moveTo: rec('moveTo'),
    lineTo: rec('lineTo'),
    arc: rec('arc'),
    fill: rec('fill'),
    stroke: rec('stroke'),
    fillRect: rec('fillRect'),
    strokeRect: rec('strokeRect'),
    fillText: rec('fillText'),
    measureText: vi.fn((text: string) => ({ width: text.length * 7 })),
  } as unknown as CanvasRenderingContext2D;
  return { ctx, calls };
}

describe('charts', () => {
  const theme = THEMES.rpg16;
  const rect: Rect = { x: 10, y: 10, w: 280, h: 160 };

  it('resolves all theme tones cleanly', () => {
    expect(resolveToneColor(theme, 'success')).toBe(theme.success);
    expect(resolveToneColor(theme, 'danger')).toBe(theme.danger);
    expect(resolveToneColor(theme, undefined)).toBe(theme.accent);
  });

  it('draws segmented ProgressBar across animation frames', () => {
    for (const t of [0, 0.5, 1]) {
      const { ctx, calls } = createMockCtx();
      drawProgressBar(ctx, { x: 0, y: 0, w: 220, h: 36 }, { label: 'HP', value: 75, max: 100 }, theme, t);
      expect(calls).toContain('fillRect');
      expect(calls).toContain('fillText');
    }
  });

  it('draws Gauge with radial arc, needle, and labels', () => {
    const { ctx, calls } = createMockCtx();
    drawGauge(ctx, { x: 0, y: 0, w: 200, h: 120 }, { label: 'COUNTER RISK', value: 74, tone: 'danger' }, theme, 1);
    expect(calls).toContain('arc');
    expect(calls).toContain('lineTo');
    expect(calls).toContain('fillText');
  });

  it('draws BarChart and handles empty arrays without throwing', () => {
    const { ctx, calls } = createMockCtx();
    drawBarChart(
      ctx,
      rect,
      {
        title: 'PRICES',
        labels: ['Grix', 'Town'],
        series: [
          { label: 'Ask', values: [30, 42] },
          { label: 'Bid', values: [22, 22] },
        ],
      },
      theme,
      0.8,
    );
    expect(calls).toContain('fillRect');
    expect(calls).toContain('fillText');

    expect(() =>
      drawBarChart(ctx, rect, { labels: [], series: [] }, theme, 1),
    ).not.toThrow();
  });

  it('draws LineChart and handles tiny rects without throwing', () => {
    const { ctx, calls } = createMockCtx();
    drawLineChart(
      ctx,
      rect,
      {
        title: 'DPS',
        labels: ['T1', 'T2', 'T3'],
        series: [{ label: 'Hero', values: [300, 480, 642] }],
      },
      theme,
      0.5,
    );
    expect(calls).toContain('lineTo');
    expect(calls).toContain('stroke');
    expect(() => drawLineChart(ctx, { x: 0, y: 0, w: 5, h: 5 }, { labels: ['A'], series: [{ label: 'S', values: [1] }] }, theme)).not.toThrow();
  });

  it('draws RadarChart with polygon rings and spokes', () => {
    const { ctx, calls } = createMockCtx();
    drawRadarChart(
      ctx,
      rect,
      {
        title: 'RESIST',
        axes: ['Fire', 'Ice', 'Void', 'Holy', 'Poison'],
        series: [{ label: 'Boss', values: [2, 8, 5, 6, 9] }],
      },
      theme,
      1,
    );
    expect(calls).toContain('fill');
    expect(calls).toContain('stroke');
    expect(calls).toContain('fillText');
  });

  it('survives partial or malformed streaming chart props without throwing', () => {
    const { ctx } = createMockCtx();
    const partialSeries = [null, { label: 'Dealt' }, { label: 123, values: null }] as unknown as Array<{
      label: string;
      values: number[];
    }>;

    expect(() =>
      drawBarChart(ctx, rect, { title: 'PARTIAL', labels: ['T1', 'T2'], series: partialSeries }, theme, 0.4),
    ).not.toThrow();
    expect(() =>
      drawLineChart(ctx, rect, { title: 'PARTIAL', labels: ['T1', 'T2'], series: partialSeries }, theme, 0.4),
    ).not.toThrow();
    expect(() =>
      drawRadarChart(
        ctx,
        rect,
        { title: 'PARTIAL', axes: ['A', 'B', 'C'], series: partialSeries },
        theme,
        0.4,
      ),
    ).not.toThrow();
  });
});
