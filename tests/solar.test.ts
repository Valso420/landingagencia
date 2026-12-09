import assert from 'node:assert/strict';
import test from 'node:test';
import { getTimes } from 'suncalc';
import {
  BUENOS_AIRES,
  getAutomaticVideoTime,
  getSceneVideoTime,
  getVideoPhase,
  SOLAR_PHASES,
  SOLAR_VIDEO_CUES,
} from '../src/lib/solar';

test('an invalid injected date is rejected explicitly', () => {
  assert.throws(() => getAutomaticVideoTime(new Date('invalid')), RangeError);
});

test('video landmarks follow actual Buenos Aires solar events throughout the year', () => {
  for (const month of ['01', '04', '07', '10']) {
    const times = getTimes(new Date(`2026-${month}-15T15:00:00Z`), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    const examples = [
      [times.solarNoon, SOLAR_VIDEO_CUES.day],
      [times.goldenHour, 2],
      [times.sunset, SOLAR_VIDEO_CUES.sunset],
      [times.dusk, 5.52],
      [times.night, SOLAR_VIDEO_CUES.night],
      [times.nightEnd, SOLAR_VIDEO_CUES.night],
      [times.dawn, 7.52],
      [times.sunrise, SOLAR_VIDEO_CUES.sunrise],
      [times.goldenHourEnd, SOLAR_VIDEO_CUES.restoredDay],
    ] as const;
    for (const [date, expected] of examples) {
      assert.ok(date);
      assert.ok(Math.abs(getAutomaticVideoTime(date) - expected) < 0.000001, `${month} ${date.toISOString()}`);
    }
  }
});

test('the video stays on the night frame between astronomical dusk and dawn', () => {
  for (const date of ['2026-01-15T04:00:00Z', '2026-07-15T04:00:00Z']) {
    assert.equal(getAutomaticVideoTime(new Date(date)), SOLAR_VIDEO_CUES.night);
  }
});

test('video timing advances with the sun and wraps only at the daylight seam', () => {
  for (const month of ['01', '07']) {
    const times = getTimes(new Date(`2026-${month}-15T15:00:00Z`), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    const start = times.solarNoon.getTime();
    const next = getTimes(new Date(start + 24 * 60 * 60_000), BUENOS_AIRES.latitude, BUENOS_AIRES.longitude);
    const cycleMinutes = Math.ceil((next.solarNoon.getTime() - start) / 60_000);
    let previous = getAutomaticVideoTime(new Date(start));
    let wrapped = false;
    for (let minute = 1; minute <= cycleMinutes; minute++) {
      const current = getAutomaticVideoTime(new Date(start + minute * 60_000));
      assert.ok(current >= 0 && current < SOLAR_VIDEO_CUES.duration);
      const difference = Math.abs(current - previous);
      assert.ok(Math.min(difference, SOLAR_VIDEO_CUES.duration - difference) < 0.15, `${month}, minute ${minute}`);
      if (current < previous) {
        assert.ok(previous > SOLAR_VIDEO_CUES.restoredDay && current < 0.01, `unexpected reversal at ${minute}`);
        wrapped = true;
      }
      previous = current;
    }
    assert.equal(wrapped, true);
  }
});

test('video timing is independent of date notation and host timezone, including both midnights', () => {
  const originalTimezone = process.env.TZ;
  try {
    for (const instant of ['2026-12-09T00:00:00Z', '2026-12-09T03:00:00Z', '2026-07-15T10:00:00Z']) {
      const expected = getAutomaticVideoTime(new Date(instant));
      for (const timezone of ['America/Argentina/Buenos_Aires', 'Asia/Tokyo', 'Pacific/Honolulu']) {
        process.env.TZ = timezone;
        assert.equal(getAutomaticVideoTime(new Date(instant)), expected);
      }
      for (const offset of [-1, 1]) {
        assert.ok(Math.abs(getAutomaticVideoTime(new Date(Date.parse(instant) + offset)) - expected) < 0.000001);
      }
    }
    assert.equal(
      getAutomaticVideoTime(new Date('2026-12-09T00:00:00Z')),
      getAutomaticVideoTime(new Date('2026-12-08T21:00:00-03:00')),
    );
  } finally {
    if (originalTimezone === undefined) delete process.env.TZ;
    else process.env.TZ = originalTimezone;
  }
});

test('development phase previews seek the verified video frames', () => {
  const date = new Date('2026-11-04T15:00:00Z');
  const expected = [8.48, 0, 3.52, 6.48];
  SOLAR_PHASES.forEach((phase, index) => {
    assert.equal(getSceneVideoTime(date, phase, true), expected[index]);
    assert.equal(getSceneVideoTime(date, phase, false), getAutomaticVideoTime(date));
  });
  assert.equal(getSceneVideoTime(date, 'invalid', true), getAutomaticVideoTime(date));
  assert.equal(getSceneVideoTime(date), getAutomaticVideoTime(date));
});

test('phase labels match the observed clip transitions and daylight loop seam', () => {
  const examples = [
    [0, 'dia'], [1.999, 'dia'], [2, 'atardecer'], [5.519, 'atardecer'],
    [5.52, 'noche'], [7.519, 'noche'], [7.52, 'amanecer'], [10.999, 'amanecer'],
    [11, 'dia'], [12, 'dia'],
  ] as const;
  for (const [time, phase] of examples) assert.equal(getVideoPhase(time), phase);
  for (const time of [NaN, Infinity, -1, 12.01]) {
    assert.throws(() => getVideoPhase(time), RangeError);
  }
  for (const phase of SOLAR_PHASES) {
    assert.equal(getVideoPhase(getSceneVideoTime(new Date(), phase, true)), phase);
  }
});

test('solar video phases change seasonally instead of following a fixed clock schedule', () => {
  assert.equal(getVideoPhase(getAutomaticVideoTime(new Date('2026-01-15T09:00:00Z'))), 'amanecer');
  assert.equal(getVideoPhase(getAutomaticVideoTime(new Date('2026-07-15T09:00:00Z'))), 'noche');
});
