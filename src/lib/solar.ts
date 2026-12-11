import { getTimes } from 'suncalc';

export const BUENOS_AIRES = { latitude: -34.6, longitude: -58.38 } as const;

export const SOLAR_PHASES = ['amanecer', 'dia', 'atardecer', 'noche'] as const;
export type SolarPhase = (typeof SOLAR_PHASES)[number];

export interface SceneLighting {
  phase: SolarPhase;
  night: number;
  deepNight: number;
  dawn: number;
  sunset: number;
}

export const PHASE_LABELS: Record<SolarPhase, string> = {
  amanecer: 'Amanecer',
  dia: 'Día',
  atardecer: 'Atardecer',
  noche: 'Noche',
};

const PREVIEW_LIGHTING: Record<SolarPhase, SceneLighting> = {
  amanecer: { phase: 'amanecer', night: 0.35, deepNight: 0, dawn: 1, sunset: 0 },
  dia: { phase: 'dia', night: 0, deepNight: 0, dawn: 0, sunset: 0 },
  atardecer: { phase: 'atardecer', night: 0.35, deepNight: 0, dawn: 0, sunset: 1 },
  noche: { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 },
};

function smoothstep(start: number, end: number, value: number): number {
  const fraction = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return fraction * fraction * (3 - 2 * fraction);
}

function eventTime(event: Date | null): number {
  if (!event || !Number.isFinite(event.getTime())) {
    throw new RangeError('A valid Buenos Aires solar event is required.');
  }
  return event.getTime();
}

export function getSceneLighting(date: Date, requestedPhase: string | null = null, development = false): SceneLighting {
  const instant = date.getTime();
  if (!Number.isFinite(instant)) throw new RangeError('A valid date is required.');

  if (development && SOLAR_PHASES.some(phase => phase === requestedPhase)) {
    return { ...PREVIEW_LIGHTING[requestedPhase as SolarPhase] };
  }

  const { latitude, longitude } = BUENOS_AIRES;
  const day = 24 * 60 * 60_000;
  const current = getTimes(date, latitude, longitude);
  const noon = eventTime(current.solarNoon);
  // Use a solar-noon cycle so neither the visitor's timezone nor civil midnight
  // changes which evening and morning belong to this instant.
  const evening = instant >= noon ? current : getTimes(new Date(noon - day), latitude, longitude);
  const morning = instant < noon ? current : getTimes(new Date(noon + day), latitude, longitude);
  const goldenHour = eventTime(evening.goldenHour);
  const sunset = eventTime(evening.sunset);
  const dusk = eventTime(evening.dusk);
  const nauticalDusk = eventTime(evening.nauticalDusk);
  const nauticalDawn = eventTime(morning.nauticalDawn);
  const dawn = eventTime(morning.dawn);
  const sunrise = eventTime(morning.sunrise);
  const goldenHourEnd = eventTime(morning.goldenHourEnd);

  if (instant >= goldenHour && instant < dusk) {
    const beforeSunset = instant <= sunset;
    const progress = beforeSunset
      ? smoothstep(goldenHour, sunset, instant)
      : smoothstep(sunset, dusk, instant);
    return {
      phase: 'atardecer',
      night: beforeSunset ? 0.35 * progress : 0.35 + 0.65 * progress,
      deepNight: 0,
      dawn: 0,
      sunset: beforeSunset ? progress : 1 - progress,
    };
  }

  if (instant >= dusk && instant < dawn) {
    return {
      ...PREVIEW_LIGHTING.noche,
      deepNight: smoothstep(dusk, nauticalDusk, instant) * (1 - smoothstep(nauticalDawn, dawn, instant)),
    };
  }

  if (instant >= dawn && instant < goldenHourEnd) {
    const beforeSunrise = instant <= sunrise;
    const progress = beforeSunrise
      ? smoothstep(dawn, sunrise, instant)
      : smoothstep(sunrise, goldenHourEnd, instant);
    return {
      phase: 'amanecer',
      night: beforeSunrise ? 1 - 0.65 * progress : 0.35 * (1 - progress),
      deepNight: 0,
      dawn: beforeSunrise ? progress : 1 - progress,
      sunset: 0,
    };
  }

  return { ...PREVIEW_LIGHTING.dia };
}
