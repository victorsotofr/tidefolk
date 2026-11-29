import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { localDate, localTime } from './engine';
import type { ForecastSnapshot, Spot } from './types';

const dayLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric' });

/** Always-visible day and hour picker for the open spot. Times are spot-local. */
export function TimeStrip({ data, spot, time, selectHour }: {
  data?: ForecastSnapshot;
  spot: Spot;
  time?: string;
  selectHour: (time: string) => void;
}) {
  const hoursStrip = useRef<HTMLDivElement>(null);
  const all = data?.hours ?? [];
  const today = localDate(new Date().toISOString(), spot.timezone);
  const days = [...new Set(all.map((h) => localDate(h.time, spot.timezone)))].filter((day) => day >= today);
  const day = time ? localDate(time, spot.timezone) : days[0];
  const hours = all.filter((h) => localDate(h.time, spot.timezone) === day && Date.parse(h.time) > Date.now() - 3600000);
  const index = time ? all.findIndex((h) => Date.parse(h.time) === Date.parse(time)) : -1;

  useEffect(() => {
    hoursStrip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [time, day]);

  if (!days.length) return null;
  function chooseDay(target: string) {
    const candidates = all.filter((h) => localDate(h.time, spot.timezone) === target && Date.parse(h.time) > Date.now() - 3600000);
    const clock = time ? localTime(time, spot.timezone) : '09:00';
    const closest = candidates.find((h) => localTime(h.time, spot.timezone) >= clock) ?? candidates.at(-1);
    if (closest) selectHour(closest.time);
  }
  const step = (offset: number) => {
    const next = all[index + offset];
    if (next && Date.parse(next.time) > Date.now() - 3600000) selectHour(next.time);
  };
  return <div className="time-strip">
    <div className="time-days" role="group" aria-label="Forecast day">
      {days.map((date) => <button type="button" key={date} aria-pressed={date === day} onClick={() => chooseDay(date)}>
        {date === today ? 'Today' : dayLabel.format(new Date(date + 'T12:00Z'))}
      </button>)}
    </div>
    <div className="time-hours-row">
      <button type="button" className="time-step" aria-label="Earlier hour" disabled={index <= 0} onClick={() => step(-1)}>
        <ChevronLeft size={16} />
      </button>
      <div className="time-hours" role="group" aria-label="Forecast hour" ref={hoursStrip}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            step(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}>
        {hours.map((h) => {
          const clock = localTime(h.time, spot.timezone);
          return <button type="button" key={h.time} aria-pressed={Date.parse(h.time) === Date.parse(time ?? '')}
            className={h.daylight === false ? 'night' : undefined} aria-label={clock + ' local'}
            onClick={() => selectHour(h.time)}>{clock.slice(0, 2)}h</button>;
        })}
      </div>
      <button type="button" className="time-step" aria-label="Later hour" disabled={index < 0 || index >= all.length - 1}
        onClick={() => step(1)}>
        <ChevronRight size={16} />
      </button>
    </div>
  </div>;
}
