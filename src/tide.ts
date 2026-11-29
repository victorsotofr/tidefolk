import type { ForecastHour } from './types.ts';

export function tideTrend(hours: ForecastHour[], time?: string) {
  const i = hours.findIndex((h) => h.time === time);
  if (i === -1 || hours[i].seaLevel == null) return 'Hourly sea level';
  const before = hours[i - 1], after = hours[i + 1];
  const current = Date.parse(hours[i].time);
  if (before?.seaLevel == null || after?.seaLevel == null ||
    current - Date.parse(before.time) !== 3600000 || Date.parse(after.time) - current !== 3600000) return 'Modelled sea level';
  const diff = after.seaLevel - before.seaLevel;
  if (diff > 0.04) return 'Rising';
  if (diff < -0.04) return 'Falling';
  return 'Little change';
}

export function tideEvents(day: ForecastHour[], all: ForecastHour[]) {
  return day.flatMap((hour, index) => {
    const i = all.indexOf(hour);
    if (i <= 0 || i >= all.length - 1) return [];
    const before = all[i - 1], after = all[i + 1], level = hour.seaLevel;
    if (level == null || before.seaLevel == null || after.seaLevel == null ||
      Date.parse(hour.time) - Date.parse(before.time) !== 3600000 ||
      Date.parse(after.time) - Date.parse(hour.time) !== 3600000) return [];
    if (before.seaLevel <= level && after.seaLevel < level)
      return [{ label: 'High tide', hour, index, level }];
    if (before.seaLevel >= level && after.seaLevel > level)
      return [{ label: 'Low tide', hour, index, level }];
    return [];
  });
}
