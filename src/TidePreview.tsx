import { useEffect, useRef } from 'react';
import type { ForecastHour } from './types';

export function TidePreview({ hours, hour }: { hours: ForecastHour[]; hour?: ForecastHour }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = Date.parse(hour?.time ?? '');
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!ctx) return;
    const height = 30, width = 88, span = 7 * 3600000;
    const nearby = hours.filter((item) => Math.abs(Date.parse(item.time) - time) <= span);
    const values = nearby.flatMap((item) => item.seaLevel == null ? [] : [item.seaLevel]);
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (!values.length) return;
    const high = Math.max(...values) + 0.05, low = Math.min(...values) - 0.05;
    const y = (n: number) => 3 + (high - n) / (high - low) * (height - 6);
    ctx.strokeStyle = '#007577';
    ctx.lineWidth = 1.75;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let previousTime = -Infinity;
    for (const item of nearby) {
      if (item.seaLevel == null) continue;
      const readingTime = Date.parse(item.time);
      const x = 2 + (readingTime - time + span) / (span * 2) * (width - 4);
      if (readingTime - previousTime === 3600000) ctx.lineTo(x, y(item.seaLevel));
      else ctx.moveTo(x, y(item.seaLevel));
      previousTime = readingTime;
    }
    ctx.stroke();
    if (hour?.seaLevel != null) {
      ctx.fillStyle = '#007577';
      ctx.beginPath();
      ctx.arc(width / 2, y(hour.seaLevel), 2.7, 0, 2 * Math.PI);
      ctx.fill();
    }
  }, [hours, hour, time]);
  return hour?.seaLevel != null ? <canvas className="tide-preview" ref={canvas} width={176} height={60} aria-hidden="true" /> : null;
}
