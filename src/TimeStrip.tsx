import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDays, localDate, localTime } from './engine';
import type { Selection } from './conditions';
import type { ForecastSnapshot, Spot } from './types';

const dayLabel = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric' });
const recent = (time: string) => Date.parse(time) > Date.now() - 3600000;

/**
 * Day and hour picker for the open spot. Times are spot-local.
 * Today and Tomorrow keep the Now and Tomorrow 09:00 presets so the map summaries follow the panel.
 */
export function TimeStrip({ data, spot, time, explicit, when, setWhen, selectHour, caption }: {
  data?: ForecastSnapshot;
  spot: Spot;
  /** The instant shown in the panel. */
  time?: string;
  /** True when the rider picked an hour rather than a preset. */
  explicit: boolean;
  when: Selection;
  setWhen: (when: Selection) => void;
  selectHour: (time: string) => void;
  caption: string;
}) {
  const hoursStrip = useRef<HTMLDivElement>(null);
  const all = data?.hours ?? [];
  const today = localDate(new Date().toISOString(), spot.timezone);
  const tomorrow = addDays(today, 1);
  const days = [...new Set([today, tomorrow, ...all.map((h) => localDate(h.time, spot.timezone))])]
    .filter((day) => day >= today).sort();
  const day = time ? localDate(time, spot.timezone) : when === 'tomorrow' ? tomorrow : today;
  const hours = all.filter((h) => localDate(h.time, spot.timezone) === day && recent(h.time));
  const index = time ? all.findIndex((h) => Date.parse(h.time) === Date.parse(time)) : -1;
  const atNow = !explicit && when === 'now';

  useEffect(() => {
    hoursStrip.current?.querySelector<HTMLElement>('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [time, day]);

  function chooseDay(target: string) {
    if (target === today) return setWhen('now');
    if (target === tomorrow) return setWhen('tomorrow');
    const candidates = all.filter((h) => localDate(h.time, spot.timezone) === target);
    const clock = time ? localTime(time, spot.timezone) : '09:00';
    const closest = candidates.find((h) => localTime(h.time, spot.timezone) >= clock) ?? candidates.at(-1);
    if (closest) selectHour(closest.time);
  }
  function step(offset: number) {
    const next = all[index + offset];
    if (next && recent(next.time)) selectHour(next.time);
  }
  return <div className="time-strip">
    <div className="time-days" role="group" aria-label="Forecast day">
      {days.map((date) => <button type="button" key={date} onClick={() => chooseDay(date)}
        aria-pressed={date === day}>
        {date === today ? 'Today' : date === tomorrow ? 'Tomorrow' : dayLabel.format(new Date(date + 'T12:00Z'))}
      </button>)}
    </div>
    {hours.length > 0 && <div className="time-hours-row">
      <button type="button" className="time-step" aria-label="Earlier hour" disabled={index <= 0 || !recent(all[index - 1].time)}
        onClick={() => step(-1)}>
        <ChevronLeft size={16} />
      </button>
      <div className="time-hours" role="group" aria-label="Forecast hour" ref={hoursStrip}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          step(event.key === 'ArrowLeft' ? -1 : 1);
        }}>
        {hours.map((h) => {
          const clock = localTime(h.time, spot.timezone);
          return <button type="button" key={h.time} aria-pressed={!!time && Date.parse(h.time) === Date.parse(time)}
            className={h.daylight === false ? 'night' : undefined} aria-label={clock + ' local'}
            onClick={() => selectHour(h.time)}>{clock.slice(0, 2)}h</button>;
        })}
      </div>
      <button type="button" className="time-step" aria-label="Later hour" disabled={index < 0 || index >= all.length - 1}
        onClick={() => step(1)}>
        <ChevronRight size={16} />
      </button>
    </div>}
    <div className="time-caption-row">
      <output className="time-caption" aria-label="Forecast time shown">{caption}</output>
      {!atNow && <button type="button" className="text-action" onClick={() => setWhen('now')}>Back to now</button>}
    </div>
  </div>;
}
