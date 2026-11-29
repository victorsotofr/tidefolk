import { Choices, times } from './Choices';
import type { ReactNode } from 'react';
import { ForecastDetails } from './ForecastDetails';
import type { Metric } from './chatContext';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Bookmark, MapPin, Waves, Wind, Timer, ChevronDown, X, Droplet, Thermometer } from 'lucide-react';
import { compassPoint, forecastTimezone } from './engine';
import { distanceLabel, nearbyBreaks } from './nearby';
import { tideTrend } from './tide';
import type { ActiveStyle, ForecastSnapshot, Spot, RidingPreferences } from './types';
import type { Reading, Selection, Stop } from './conditions';
import { Planner, type ConversationProps, type TripActions } from './Planner';
import { TimeStrip } from './TimeStrip';
import { AlertButton } from './AlertButton';
import { TidePreview } from './TidePreview';
import { MapConditions } from './MapConditions';
import { swellExposure } from './mapDirections';
function bearing(n: number | null | undefined) {
  return n == null
    ? '—'
    : 'From ' +
        compassPoint(n) +
        ' · ' +
        Math.round(n) +
        '°';
}
function sectorLabel(sector: [number, number]) {
  const points = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return sector.map((heading) => points[Math.round(heading / 22.5) % 16]).join('–');
}
export function SpotPanel({
  spot,
  hidden,
  reading,
  data,
  profile,
  activityStyle,
  chooseActivity,
  when,
  setWhen,
  selectedHour,
  selectHour,
  followedListId,
  openNearby,
  fitNearby,
  backToList,
  saved,
  toggle,
  alertActive,
  toggleAlert,
  actionsDisabled,
  accountError,
  social,
  close,
  route,
  ...conversation
}: ConversationProps & TripActions & {
  spot: Spot;
  hidden: boolean;
  reading: Reading;
  data?: ForecastSnapshot;
  profile: RidingPreferences;
  activityStyle: ActiveStyle;
  chooseActivity: (style: ActiveStyle) => void;
  when: Selection;
  setWhen: (v: Selection) => void;
  selectedHour?: string;
  selectHour: (time: string) => void;
  followedListId?: string;
  openNearby: (spot: Spot) => void;
  fitNearby: (spots: Spot[]) => void;
  backToList?: () => void;
  saved: boolean;
  toggle: () => void;
  alertActive: boolean;
  toggleAlert: () => void;
  actionsDisabled?: boolean;
  accountError?: string;
  social?: ReactNode;
  close: () => void;
  route: Stop[];
}) {
  const title = useRef<HTMLHeadingElement>(null);
  const forecast = useRef<HTMLDivElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), [spot.id]);
  const h = reading.hour;
  const [metric, inspect] = useState<Metric | null>(null);
  const [showNearby, setShowNearby] = useState(false);
  const nearby = nearbyBreaks(spot, profile.activity, spot.id);
  const supportsActivity = spot.activities.includes(profile.activity);
  const sailing = profile.activity === 'windsurf';
  const reference = !sailing ? spot.surfReference : undefined;
  const localSwell = swellExposure(spot, profile.activity, activityStyle !== 'freeride');
  const tide = tideTrend(data?.hours ?? [], h?.time);
  const wave = { label: 'Waves' as const, Icon: Waves, tone: 'direction-swell', value: h?.waveHeight, unit: 'm', sub: 'Offshore model' };
  const swell = { label: 'Swell' as const, Icon: Timer, tone: 'direction-swell', value: h?.swellPeriod, unit: 's', sub: bearing(h?.swellDirection) };
  const wind = {
    label: 'Wind' as const, Icon: Wind, tone: 'direction-wind', value: h?.wind, unit: 'kn',
    sub: bearing(h?.windDirection),
  };
  const metrics = sailing ? [wind, wave, swell] : [wave, swell, wind];

  return (
    <aside className="panel" aria-label="Spot details" hidden={hidden}>
      <Planner {...conversation} {...{ spot, profile, when, route, forecastTime: selectedHour }}
        view={{ metric: metric ?? undefined, followedListId }}
        openForecast={(focus, time) => {
          if (time && data?.hours.some((h) => h.time === time)) selectHour(time);
          inspect(focus);
          requestAnimationFrame(() => forecast.current?.scrollIntoView({ block: 'nearest' }));
        }}>
        <div className="spotbody">
          <header>
            {backToList && (
              <button aria-label="Back to list" onClick={backToList}><ArrowLeft size={17} /></button>
            )}
            <span>{spot.region}</span>
            <button
              aria-label={saved ? 'Unsave spot' : 'Save spot'}
              disabled={actionsDisabled}
              onClick={toggle}
            >
              <Bookmark size={17} fill={saved ? 'currentColor' : 'none'} />
            </button>
            {saved && <AlertButton name={spot.name} active={alertActive} disabled={actionsDisabled} toggle={toggleAlert} />}
            <button aria-label="Close spot" onClick={close}>
              <X size={18} />
            </button>
          </header>
          <h2 ref={title} tabIndex={-1}>
            {spot.name}
          </h2>
          {accountError && <p className="account-error" role="alert">{accountError}</p>}
          {!supportsActivity && (
            <div className="activity-note">
              <span>Listed for {sailing ? 'surfing' : 'windsurfing'}</span>
              <button className="text-action" onClick={() => chooseActivity(sailing ? 'surf' : 'freeride')}>
                Switch to {sailing ? 'Surf' : 'Windsurf'}
              </button>
            </div>
          )}
          {nearby.length > 0 && (
            <div className="nearby">
              <button type="button" className="nearby-toggle" aria-expanded={showNearby}
                onClick={() => setShowNearby(!showNearby)}>
                <MapPin size={14} /> Nearby breaks <span>{nearby.length}</span> <ChevronDown size={14} />
              </button>
              {showNearby && (
                <>
                <ul className="nearby-list" aria-label="Nearby breaks">
                  {nearby.map(({ spot: other, distance }) => (
                    <li key={other.id}>
                      <button type="button" onClick={() => openNearby(other)}>
                        <strong>{other.name}</strong>
                        <small>{distanceLabel(distance)}</small>
                        <ArrowUpRight size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
                <button type="button" className="fit-nearby"
                  onClick={() => fitNearby([spot, ...nearby.map((entry) => entry.spot)])}>
                  Show nearby on map
                </button>
                </>
              )}
            </div>
          )}
          <div className="timebar">
            <Choices
              label="Forecast time"
              value={selectedHour ? undefined : when}
              options={times}
              onChange={setWhen}
            />
            <span>
              {h
                ? new Intl.DateTimeFormat('en-GB', {
                    timeZone: forecastTimezone(h.time, spot.timezone),
                    weekday: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                    timeZoneName: 'short',
                  }).format(new Date(h.time))
                : selectedHour ? 'Requested hour unavailable' : 'Local time unavailable'}
            </span>
          </div>
          <TimeStrip data={data} spot={spot} time={selectedHour ?? h?.time} selectHour={selectHour} />
          {(h?.waterTemperature != null || h?.airTemperature != null) && <dl className="temperature-readings" aria-label="Model temperatures">
            {h?.waterTemperature != null && <div><dt><Droplet size={14} /> Sea surface</dt><dd>{Math.round(h.waterTemperature)} °C</dd></div>}
            {h?.airTemperature != null && <div><dt><Thermometer size={14} /> Air</dt><dd>{Math.round(h.airTemperature)} °C</dd></div>}
          </dl>}
          <div className="metrics" aria-label={sailing ? 'Windsurf forecast metrics' : 'Surf forecast metrics'}>
            {metrics.map(({ label, Icon, tone, value, unit, sub }) => (
              <button
                key={label}
                className={tone}
                aria-label={label + ' hourly forecast'}
                aria-expanded={metric === label}
                onClick={() =>
                  inspect(metric === label ? null : label)
                }
              >
                <small><Icon size={16} aria-hidden="true" />{label}</small>
                <strong>
                  {value == null ? '—' : Number(Number(value).toFixed(1))}{' '}
                  <em>{unit}</em>
                </strong>
                <span>{sub}</span>
                {label === 'Wind' && h?.gust != null && <span>Gusts {Number(h.gust.toFixed(1))} kn</span>}
              </button>
            ))}
          </div>
          <button type="button" className="tide-toggle" aria-expanded={metric === 'Tide'}
            onClick={() => inspect(metric === 'Tide' ? null : 'Tide')}>
            <Waves size={19} />
            <span className="tide-label"><strong>Tide</strong><small>{tide}</small></span>
            <strong className="tide-level">{h?.seaLevel != null ? h.seaLevel.toFixed(2) + ' m' : '—'}</strong>
            <TidePreview hours={data?.hours ?? []} hour={h} />
            <ChevronDown size={15} />
          </button>
          {metric && (
            <div ref={forecast}>
            <ForecastDetails
              key={spot.id + when + metric}
              metric={metric}
              data={data}
              spot={spot}
              time={selectedHour ?? h?.time}
              selectHour={selectHour}
            />
            </div>
          )}
          {supportsActivity && <div className={'outlook ' + reading.tone}>
            {reading.judgement && <span className={'forecast-judgement ' + reading.judgement}
              title="Indicative rating for the selected riding mode" aria-label={'Indicative forecast rating: ' + reading.judgement}>{reading.judgement}</span>}
            <strong>{reading.label}</strong>
            <p>{reading.reason}</p>
          </div>}
          <details className="surf-reference">
            <summary><span>Local conditions guide</span> {activityStyle !== 'freeride' && <MapConditions exposure={localSwell} />}</summary>
            <section aria-label="Local conditions">
              <dl>
                <div><dt>Preferred swell</dt><dd>{localSwell ? sectorLabel(localSwell) : '—'}</dd></div>
                <div><dt>Preferred wind</dt><dd>{reference?.wind ? sectorLabel(reference.wind) : '—'}</dd></div>
                <div><dt>Preferred tide</dt><dd>{reference?.tide ?? (spot.tideGuide ? 'See tide notes' : '—')}</dd></div>
              </dl>
              {reference ? <a href={reference.source}>Local guide <ArrowUpRight size={12} /></a>
                : <p>{localSwell ? 'Swell directions are approximate.' : 'Local preferences are undocumented for this spot.'}</p>}
            </section>
          </details>
          <details>
            <summary>About this break</summary>
            <p>
              {spot.breakType} · {spot.note}{' '}{spot.source && <a href={spot.source}>{spot.source.startsWith('https://www.openstreetmap.org/') ? 'OpenStreetMap ↗' : 'Local guide ↗'}</a>}
            </p>
            {!spot.inland && <p>Wave heights come from the offshore model cell.</p>}
          </details>
          {social}
        </div>
      </Planner>
    </aside>
  );
}
