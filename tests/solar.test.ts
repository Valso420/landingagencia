import assert from 'node:assert/strict';
import test from 'node:test';
import { getTimes } from 'suncalc';
import {
  BUENOS_AIRES,
  getSceneLighting,
  SOLAR_PHASES,
  type SceneLighting,
} from '../src/lib/solar';

function assertLighting(actual: SceneLighting, expected: SceneLighting): void {
  assert.equal(actual.phase, expected.phase);
  for (const key of ['night', 'deepNight', 'dawn', 'sunset'] as const) {
    assert.ok(Math.abs(actual[key] - expected[key]) < 0.000001, `${key} was ${actual[key]}`);
  }
}

test('an invalid date is rejected, including development previews', () => {
  assert.throws(() => getSceneLighting(new Date('invalid')), RangeError);
  assert.throws(() => getSceneLighting(new Date('invalid'), 'dia', true), RangeError);
});

test('lighting landmarks follow Buenos Aires solar events throughout the year', () => {
  for (const month of ['01', '04', '07', '10']) {
    const times = getTimes(new Date(`2026-${month}-15T15:00:00Z`), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    const examples = [
      [times.solarNoon, { phase: 'dia', night: 0, deepNight: 0, dawn: 0, sunset: 0 }],
      [times.goldenHour, { phase: 'atardecer', night: 0, deepNight: 0, dawn: 0, sunset: 0 }],
      [times.sunset, { phase: 'atardecer', night: 0.35, deepNight: 0, dawn: 0, sunset: 1 }],
      [times.dusk, { phase: 'noche', night: 1, deepNight: 0, dawn: 0, sunset: 0 }],
      [times.nauticalDusk, { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 }],
      [times.night, { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 }],
      [times.nightEnd, { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 }],
      [times.nauticalDawn, { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 }],
      [times.dawn, { phase: 'amanecer', night: 1, deepNight: 0, dawn: 0, sunset: 0 }],
      [times.sunrise, { phase: 'amanecer', night: 0.35, deepNight: 0, dawn: 1, sunset: 0 }],
      [times.goldenHourEnd, { phase: 'dia', night: 0, deepNight: 0, dawn: 0, sunset: 0 }],
    ] as const;
    for (const [date, expected] of examples) {
      assert.ok(date);
      assertLighting(getSceneLighting(date), expected);
    }
  }
});

test('lighting stays bounded and continuous over complete summer and winter days', () => {
  for (const month of ['01', '07']) {
    const start = Date.parse(`2026-${month}-15T00:00:00-03:00`);
    let previous = getSceneLighting(new Date(start));
    for (let minute = 1; minute <= 24 * 60; minute++) {
      const current = getSceneLighting(new Date(start + minute * 60_000));
      for (const key of ['night', 'deepNight', 'dawn', 'sunset'] as const) {
        assert.ok(current[key] >= 0 && current[key] <= 1);
        assert.ok(Math.abs(current[key] - previous[key]) < 0.065, `${month}, minute ${minute}, ${key}`);
      }
      assert.equal(current.dawn * current.sunset, 0);
      previous = current;
    }
  }
});

test('night and deep-night lighting increase at dusk and decrease at dawn', () => {
  for (const month of ['01', '07']) {
    const times = getTimes(new Date(`2026-${month}-15T15:00:00Z`), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    for (const [key, start, end, direction] of [
      ['night', times.goldenHour, times.dusk, 1],
      ['night', times.dawn, times.goldenHourEnd, -1],
      ['deepNight', times.dusk, times.nauticalDusk, 1],
      ['deepNight', times.nauticalDawn, times.dawn, -1],
    ] as const) {
      assert.ok(start && end);
      let previous = getSceneLighting(start)[key];
      for (let step = 1; step <= 100; step++) {
        const time = start.getTime() + (end.getTime() - start.getTime()) * step / 100;
        const current = getSceneLighting(new Date(time))[key];
        assert.ok(direction * (current - previous) >= -0.000001);
        previous = current;
      }
    }
  }
});

test('deep-night lighting is continuous at civil and nautical twilight boundaries', () => {
  for (const month of ['01', '04', '07', '10']) {
    const times = getTimes(new Date(`2026-${month}-15T15:00:00Z`), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    for (const [date, expected] of [
      [times.dusk, 0],
      [times.nauticalDusk, 1],
      [times.nauticalDawn, 1],
      [times.dawn, 0],
    ] as const) {
      assert.ok(date);
      for (const offset of [-1, 0, 1]) {
        const actual = getSceneLighting(new Date(date.getTime() + offset)).deepNight;
        assert.ok(Math.abs(actual - expected) < 0.000001);
      }
    }
    for (const [start, end] of [
      [times.dusk, times.nauticalDusk],
      [times.nauticalDawn, times.dawn],
    ] as const) {
      assert.ok(start && end);
      const midpoint = new Date((start.getTime() + end.getTime()) / 2);
      assert.ok(Math.abs(getSceneLighting(midpoint).deepNight - 0.5) < 0.000001);
    }
  }
});

test('lighting is independent of date notation and host timezone, including both midnights', () => {
  const originalTimezone = process.env.TZ;
  try {
    for (const instant of ['2026-12-09T00:00:00Z', '2026-12-09T03:00:00Z', '2026-07-15T10:00:00Z']) {
      const expected = getSceneLighting(new Date(instant));
      for (const timezone of ['America/Argentina/Buenos_Aires', 'Asia/Tokyo', 'Pacific/Honolulu']) {
        process.env.TZ = timezone;
        assert.deepEqual(getSceneLighting(new Date(instant)), expected);
      }
      for (const offset of [-1, 1]) {
        const current = getSceneLighting(new Date(Date.parse(instant) + offset));
        for (const key of ['night', 'deepNight', 'dawn', 'sunset'] as const) {
          assert.ok(Math.abs(current[key] - expected[key]) < 0.000001);
        }
      }
    }
    assert.deepEqual(
      getSceneLighting(new Date('2026-12-09T00:00:00Z')),
      getSceneLighting(new Date('2026-12-08T21:00:00-03:00')),
    );
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test('development phase previews use representative lighting and production ignores overrides', () => {
  const date = new Date('2026-11-04T15:00:00Z');
  const expected: SceneLighting[] = [
    { phase: 'amanecer', night: 0.35, deepNight: 0, dawn: 1, sunset: 0 },
    { phase: 'dia', night: 0, deepNight: 0, dawn: 0, sunset: 0 },
    { phase: 'atardecer', night: 0.35, deepNight: 0, dawn: 0, sunset: 1 },
    { phase: 'noche', night: 1, deepNight: 1, dawn: 0, sunset: 0 },
  ];
  SOLAR_PHASES.forEach((phase, index) => {
    assertLighting(getSceneLighting(date, phase, true), expected[index]);
    assert.deepEqual(getSceneLighting(date, phase, false), getSceneLighting(date));
  });
  assert.deepEqual(getSceneLighting(date, 'invalid', true), getSceneLighting(date));
  const firstPreview = getSceneLighting(date, 'noche', true);
  firstPreview.night = 0;
  assert.equal(getSceneLighting(date, 'noche', true).night, 1);
});

test('solar phases change seasonally instead of following a fixed clock schedule', () => {
  assert.equal(getSceneLighting(new Date('2026-01-15T09:00:00Z')).phase, 'amanecer');
  assert.equal(getSceneLighting(new Date('2026-07-15T09:00:00Z')).phase, 'noche');
});
