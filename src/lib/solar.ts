import { getTimes } from 'suncalc';

export const BUENOS_AIRES = { latitude: -34.6, longitude: -58.38 } as const;

export const SOLAR_PHASES = ['amanecer', 'dia', 'atardecer', 'noche'] as const;
export type SolarPhase = (typeof SOLAR_PHASES)[number];

export const SOLAR_VIDEO_CUES = {
  day: 0,
  sunset: 3.52,
  night: 6.48,
  sunrise: 8.48,
  restoredDay: 11.52,
  duration: 12,
} as const;

export const PHASE_LABELS: Record<SolarPhase, string> = {
  amanecer: 'Amanecer',
  dia: 'Día',
  atardecer: 'Atardecer',
  noche: 'Noche',
};

function smoothstep(start: number, end: number, value: number): number {
  const fraction = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return fraction * fraction * (3 - 2 * fraction);
}

export function getVideoPhase(time: number): SolarPhase {
  if (!Number.isFinite(time) || time < 0 || time > SOLAR_VIDEO_CUES.duration) {
    throw new RangeError('A video time between zero and twelve seconds is required.');
  }
  if (time < 2 || time >= 11) return 'dia';
  if (time < 5.52) return 'atardecer';
  if (time < 7.52) return 'noche';
  return 'amanecer';
}

function eventTime(event: Date | null): number {
  if (!event || !Number.isFinite(event.getTime())) {
    throw new RangeError('A valid Buenos Aires solar event is required.');
  }
  return event.getTime();
}

export function getAutomaticVideoTime(date: Date): number {
  const instant = date.getTime();
  if (!Number.isFinite(instant)) throw new RangeError('A valid date is required.');

  const { latitude, longitude } = BUENOS_AIRES;
  const day = 24 * 60 * 60_000;
  const current = getTimes(date, latitude, longitude);
  const noon = eventTime(current.solarNoon);
  const evening = instant >= noon ? current : getTimes(new Date(noon - day), latitude, longitude);
  const morning = instant < noon ? current : getTimes(new Date(noon + day), latitude, longitude);

  // Solar noon crosses the video's daylight seam. Absolute solar instants keep
  // the timeline independent of the visitor's timezone and civil midnight.
  const anchors: Array<[number, number]> = [
    [eventTime(evening.solarNoon), SOLAR_VIDEO_CUES.day],
    [eventTime(evening.goldenHour), 2],
    [eventTime(evening.sunset), SOLAR_VIDEO_CUES.sunset],
    [eventTime(evening.dusk), 5.52],
    [eventTime(evening.night), SOLAR_VIDEO_CUES.night],
    [eventTime(morning.nightEnd), SOLAR_VIDEO_CUES.night],
    [eventTime(morning.dawn), 7.52],
    [eventTime(morning.sunrise), SOLAR_VIDEO_CUES.sunrise],
    [eventTime(morning.goldenHourEnd), SOLAR_VIDEO_CUES.restoredDay],
    [eventTime(morning.solarNoon), SOLAR_VIDEO_CUES.duration],
  ];

  for (let index = 1; index < anchors.length; index++) {
    const [end, endTime] = anchors[index];
    if (instant <= end) {
      const [start, startTime] = anchors[index - 1];
      return startTime + smoothstep(start, end, instant) * (endTime - startTime);
    }
  }
  return SOLAR_VIDEO_CUES.day;
}

export function getSceneVideoTime(date: Date, requestedPhase: string | null = null, development = false): number {
  if (development && SOLAR_PHASES.some((phase) => phase === requestedPhase)) {
    return {
      amanecer: SOLAR_VIDEO_CUES.sunrise,
      dia: SOLAR_VIDEO_CUES.day,
      atardecer: SOLAR_VIDEO_CUES.sunset,
      noche: SOLAR_VIDEO_CUES.night,
    }[requestedPhase as SolarPhase];
  }
  return getAutomaticVideoTime(date);
}
