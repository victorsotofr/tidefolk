import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ForecastHour, ForecastSnapshot, Spot } from './types';
import { compassPoint, forecastTimezone, inSector, localDate, localTime } from './engine';
import { ForecastPlot, type PlotScale, type PlotSeries } from './ForecastPlot';
import { tideEvents, tideTrend } from './tide';

import type { Metric } from './chatContext';
const series: Record<Metric, PlotSeries[]> = {
  Wind: [
    { color: '#8455a6', value: (h) => h.gust, dashed: true },
    { color: '#1356af', value: (h) => h.wind },
  ],
  Waves: [{ color: '#1356af', value: (h) => h.waveHeight }],
  Swell: [{ color: '#1356af', value: (h) => h.swellPeriod }],
  Tide: [{ color: '#176c84', value: (h) => h.seaLevel }],
};
const units: Record<Metric, string> = { Wind: 'kn', Waves: 'm', Swell: 's', Tide: 'm' };
const value = (n: number | null | undefined, unit: string, digits = 1) =>
  n == null ? '—' : Number(n.toFixed(digits)) + ' ' + unit;
const direction = (n: number | null | undefined) => n == null ? '—' : compassPoint(n) + ' · ' + Math.round(n) + '°';
const dayFormat = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short',
});

const references: Record<Metric, number> = { Waves: 1.5, Swell: 10, Wind: 15, Tide: 0 };

function plotScale(metric: Metric, hours: ForecastHour[]): PlotScale {
  const values = series[metric].flatMap((line) => hours.map(line.value)).filter((n): n is number => n != null);
  const reference = references[metric];
  if (metric === 'Tide') {
    const reach = Math.max(1, Math.ceil(Math.max(0, ...values.map(Math.abs))));
    return { low: -reach, high: reach, reference };
  }
  const high = Math.max(2 * reference, Math.ceil(Math.max(0, ...values) / reference) * reference);
  return { low: 0, high, reference };
}

function readings(metric: Metric, hour: ForecastHour, spot: Spot, all: ForecastHour[]) {
  switch (metric) {
    case 'Wind':
      return [
        ['Wind', value(hour.wind, 'kn')],
        ['Gusts', value(hour.gust, 'kn')],
        ['From', direction(hour.windDirection)],
      ];
    case 'Waves':
      return [
        ['Wave height', value(hour.waveHeight, 'm')],
        ['Primary swell', value(hour.swellHeight, 'm')],
        ['Daylight', hour.daylight == null ? '—' : hour.daylight ? 'Day' : 'Night'],
      ];
    case 'Swell':
      return [
        ['Period', value(hour.swellPeriod, 's')],
        ['From', direction(hour.swellDirection)],
        ...(spot.swellWindow ? [['Exposure', hour.swellDirection == null ? '—' : inSector(hour.swellDirection, spot.swellWindow) ? 'Lines up' : 'Outside window']] : []),
        ...(hour.secondaryHeight == null || hour.secondaryHeight <= 0 ? [] : [[
          'Secondary', [value(hour.secondaryHeight, 'm'), value(hour.secondaryPeriod, 's'), direction(hour.secondaryDirection)].join(' · '),
        ]]),
      ];
    case 'Tide':
      return [['Sea level', value(hour.seaLevel, 'm', 2)], ['Trend', tideTrend(all, hour.time)]];
  }
}

export function ForecastDetails({ metric, data, spot, time, selectHour }: {
  metric: Metric;
  data?: ForecastSnapshot;
  spot: Spot;
  time?: string;
  selectHour: (time: string) => void;
}) {
  const section = useRef<HTMLElement>(null);
  const all = data?.hours ?? [];
  const days = [...new Set(all.map((h) => localDate(h.time, spot.timezone)))];
  const day = time ? localDate(time, spot.timezone)
    : days.find((date) => date === localDate(new Date().toISOString(), spot.timezone)) ?? days[0];
  const previousDay = days.findLastIndex((date) => date < day);
  const nextDay = days.findIndex((date) => date > day);
  const hours = all.filter((h) => localDate(h.time, spot.timezone) === day);
  const selected = time ? hours.findIndex((h) => Date.parse(h.time) === Date.parse(time)) : 0;
  const hour = hours[selected];
  const absoluteHour = hour ? all.findIndex((h) => h.time === hour.time) : -1;
  const previousHour = all[absoluteHour - 1];
  const nextHour = absoluteHour >= 0 ? all[absoluteHour + 1] : undefined;
  const events = metric === 'Tide' ? tideEvents(hours, all) : [];

  useEffect(() => {
    const el = section.current;
    const panel = el?.closest<HTMLElement>('.panel-scroll');
    if (!el || !panel) return;
    const bounds = el.getBoundingClientRect(), visible = panel.getBoundingClientRect();
    panel.scrollTop += Math.max(0, Math.min(bounds.bottom - visible.bottom + 6, bounds.top - visible.top - 4));
  }, [metric, data]);

  function chooseDay(index: number) {
    const target = days[index];
    const candidates = all.filter((h) => localDate(h.time, spot.timezone) === target);
    const clock = time ? localTime(time, spot.timezone) : '09:00';
    const closest = candidates.find((h) => localTime(h.time, spot.timezone) >= clock) ?? candidates.at(-1);
    if (closest) selectHour(closest.time);
  }

  return (
    <section className="hourly forecast-detail" ref={section} aria-label={metric + ' forecast'}>
      <header>
        <strong>{metric === 'Tide' ? 'Water level' : metric === 'Swell' ? 'Swell period' : metric + ' by hour'}</strong>
        <button aria-label="Previous forecast day" disabled={previousDay < 0} onClick={() => chooseDay(previousDay)}>
          <ChevronLeft size={16} />
        </button>
        <span>{day && dayFormat.format(new Date(day + 'T12:00Z'))}</span>
        <button aria-label="Next forecast day" disabled={nextDay < 0} onClick={() => chooseDay(nextDay)}>
          <ChevronRight size={16} />
        </button>
      </header>
      {hour ? (
        <>
          <div className="forecast-plot-label">
            <span>{units[metric]}</span>
            <div>
              {metric === 'Wind' && <><span className="wind-key">Wind</span><span className="gust-key">Gusts</span></>}
              {hours.some((reading) => reading.daylight === false) && <span className="night-key">Night</span>}
            </div>
          </div>
          <ForecastPlot title={metric === 'Tide' ? 'Hourly modelled sea level curve' : 'Hourly ' + metric.toLowerCase() + ' chart'}
            hours={hours} series={series[metric]} selected={selected} events={events.map((e) => e.index)}
            choose={selectHour} timezone={spot.timezone} scale={plotScale(metric, all)} />
          <div className="forecast-hour-controls">
            <button aria-label="Previous forecast hour" disabled={!previousHour}
              onClick={() => selectHour(previousHour.time)}><ChevronLeft size={16} /></button>
            <output aria-label="Selected local forecast hour">{localTime(hour.time, spot.timezone)} <small>local</small></output>
            <button aria-label="Next forecast hour" disabled={!nextHour}
              onClick={() => nextHour && selectHour(nextHour.time)}><ChevronRight size={16} /></button>
          </div>
          <dl className="forecast-values">
            {readings(metric, hour, spot, all).map(([label, reading]) => (
              <div key={label}><dt>{label}</dt><dd>{reading}</dd></div>
            ))}
          </dl>
          {!!events.length && (
            <div className="tide-turns" aria-label="Modelled high and low tides">
              {events.map(({ label, hour: event, level }) => (
                <button key={event.time} type="button" aria-pressed={event.time === hour.time} onClick={() => selectHour(event.time)}>
                  <span>{label}</span><strong>{localTime(event.time, spot.timezone)}</strong><small>{value(level, 'm', 2)}</small>
                </button>
              ))}
            </div>
          )}
        </>
      ) : <p className="forecast-empty">{time ? 'Forecast unavailable for the requested hour.' : 'Hourly coverage is pending.'}</p>}
      {metric === 'Tide' && spot.tideGuide && (
        <p className="tide-note">{spot.tideGuide.note}{' '}<a href={spot.tideGuide.source}>Local tide guidance ↗</a></p>
      )}
      <small>
        Open-Meteo · {spot.timezone}
        {data?.fetchedAt && ' · Updated ' + new Date(data.fetchedAt).toLocaleString('en-GB', {
          timeZone: forecastTimezone(data.fetchedAt, spot.timezone), hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short',
        })}
        {metric === 'Tide' && <><br />Modelled sea level relative to mean sea level. Coastal timing is approximate.</>}
      </small>
    </section>
  );
}
