import { useEffect, useRef } from 'react';
import type { ForecastHour } from './types';
import { localTime } from './engine';

export type PlotScale = { low: number; high: number; reference: number };

export interface PlotSeries {
  color: string;
  value: (hour: ForecastHour) => number | null | undefined;
  dashed?: boolean;
}

const width = 340, height = 150, left = 30, right = 17, top = 14, bottom = 28;
const gridHeight = height - top - bottom;

export function ForecastPlot({
  title, hours, series, selected, events, timezone, scale, choose,
}: {
  title: string;
  hours: ForecastHour[];
  series: PlotSeries[];
  selected: number;
  events?: number[];
  timezone: string;
  scale: PlotScale;
  choose: (time: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const values = series.flatMap((line) => hours.map(line.value)).filter((n): n is number => n != null);
  const { low, high, reference } = scale;
  const span = high - low;
  const x = (i: number) => left + i * (width - left - right) / Math.max(1, hours.length - 1);
  const y = (value: number) => top + (high - value) / span * gridHeight;

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx || !values.length) return;
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = '#edf3fa';
    hours.forEach((hour, index) => {
      if (hour.daylight !== false) return;
      const start = index === 0 ? left : (x(index - 1) + x(index)) / 2;
      const end = index === hours.length - 1 ? width - right : (x(index) + x(index + 1)) / 2;
      ctx.fillRect(start, top, end - start, gridHeight);
    });
    ctx.font = '11px system-ui, sans-serif';
    ctx.lineWidth = 1;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (const tick of [high, reference, low]) {
      const yy = y(tick);
      ctx.fillStyle = '#526781';
      ctx.strokeStyle = tick === reference ? '#9eb6cf' : '#dce6f0';
      ctx.setLineDash(tick === reference ? [3, 4] : []);
      ctx.beginPath();
      ctx.moveTo(left, yy);
      ctx.lineTo(width - right, yy);
      ctx.stroke();
      ctx.fillText(String(Number(tick.toFixed(1))), left - 5, yy);
    }
    ctx.setLineDash([]);
    for (const line of series) {
      const runs: { x: number; y: number }[][] = [];
      for (const [i, hour] of hours.entries()) {
        const value = line.value(hour);
        if (value == null) continue;
        if (i === 0 || line.value(hours[i - 1]) == null) runs.push([]);
        runs.at(-1)!.push({ x: x(i), y: y(value) });
      }
      const fill = ctx.createLinearGradient(0, top, 0, height - bottom);
      fill.addColorStop(0, line.color + '38');
      fill.addColorStop(1, line.color + '08');
      ctx.fillStyle = fill;
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.dashed ? 1.7 : 2.25;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const points of runs) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
        ctx.setLineDash(line.dashed ? [4, 4] : []);
        ctx.stroke();
        if (!line.dashed && points.length > 1) {
          ctx.lineTo(points.at(-1)!.x, height - bottom);
          ctx.lineTo(points[0].x, height - bottom);
          ctx.closePath();
          ctx.fill();
        }
      }
    }
    ctx.setLineDash([]);
    if (selected >= 0) {
      ctx.strokeStyle = '#748da9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x(selected), top);
      ctx.lineTo(x(selected), height - bottom);
      ctx.stroke();
    }
    for (const line of series) {
      ctx.fillStyle = line.color;
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      const points = events ?? [];
      const markers = hours.filter((hour) => line.value(hour) != null).length <= 1
        ? hours.map((_, i) => i) : points;
      for (const index of new Set([...markers, selected])) {
        const hour = hours[index];
        const value = hour && line.value(hour);
        if (value == null) continue;
        ctx.beginPath();
        ctx.arc(x(index), y(value), index === selected ? 5 : 3, 0, 2 * Math.PI);
        ctx.stroke();
        ctx.fill();
      }
    }
    ctx.fillStyle = '#526781';
    ctx.textAlign = 'center';
    const ticks = new Set([0, Math.floor(hours.length / 3), Math.floor(hours.length * 2 / 3), hours.length - 1]);
    for (const i of ticks) {
      if (i < 0) continue;
      ctx.font = (i === selected ? '600 ' : '') + '11px system-ui, sans-serif';
      ctx.fillText(localTime(hours[i].time, timezone), x(i), height - 10);
    }
  });

  if (!values.length) return <p className="forecast-empty">Forecast readings are unavailable for this day.</p>;
  return (
    <canvas className="forecast-plot" ref={canvas} role="img" aria-label={title}
      data-scale={low + '–' + high} data-reference={reference}
      width={width * 2} height={height * 2}
      onClick={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        const relative = ((event.clientX - rect.left) / rect.width * width - left) / (width - left - right);
        const index = Math.max(0, Math.min(hours.length - 1, Math.round(relative * (hours.length - 1))));
        choose(hours[index].time);
      }}
    />
  );
}
