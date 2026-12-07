import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { normalizePlan } from '../src/plan/plan.js';
import { evaluateDose } from '../src/dose/exposure.js';

const seed = JSON.parse(await readFile(new URL('../fixtures/river-room.json', import.meta.url), 'utf8'));
const withReadings = readings => normalizePlan({ ...seed, readings });
const clock = { date: '2026-12-07', minute: 720 };
const near = (value, expected) => assert.ok(Math.abs(value - expected) < 1e-8, value + ' ≠ ' + expected);

test('a reading fixes its half-open window and other minutes keep the routes in force', () => {
  const plan = withReadings([{ id: 'm1', work: 'paper', date: '2026-12-07', start: 720, end: 780, lux: 10 }]);
  const paper = evaluateDose(plan, clock).find(row => row.id === 'paper');
  const southLux = 70 - 10 * Math.sqrt(17);
  const fullDay = (24 + 8) * 6 + southLux;
  // The window's exact route estimate is removed, then the measured average replaces it.
  const covered = (24 + 8) * 1 + southLux * .5 * 1;
  near(paper.daily[0].measured, 10);
  near(paper.daily[0].estimated, fullDay - covered);
  near(paper.daily[0].dose, 10 + fullDay - covered);
  assert.equal(paper.daily[0].measuredMinutes, 60);
  // Untouched days keep the full route estimate and no measured share.
  near(paper.daily[1].estimated, fullDay);
  near(paper.daily[1].measured, 0);
  near(paper.planned, fullDay - covered + 10 + 4 * fullDay);
  // Prior quota is kept as a separate opening figure.
  near(paper.total, 200 + paper.planned);
  near(paper.estimated, paper.planned - paper.measured);
});

test('overlapping different readings reject the whole write, a correction replaces only its own record', () => {
  assert.throws(() => withReadings([
    { id: 'a', work: 'paper', date: '2026-12-07', start: 600, end: 720, lux: 5 },
    { id: 'b', work: 'paper', date: '2026-12-07', start: 700, end: 800, lux: 6 }
  ]), /重叠/);
  // Half-open touching windows do not overlap.
  const adjacent = withReadings([
    { id: 'a', work: 'paper', date: '2026-12-07', start: 600, end: 720, lux: 5 },
    { id: 'b', work: 'paper', date: '2026-12-07', start: 720, end: 800, lux: 6 }
  ]);
  assert.equal(adjacent.readings.length, 2);
  // Different works may share a window.
  const separate = withReadings([
    { id: 'a', work: 'paper', date: '2026-12-07', start: 600, end: 720, lux: 5 },
    { id: 'b', work: 'bronze', date: '2026-12-07', start: 600, end: 720, lux: 5 }
  ]);
  assert.equal(separate.readings.length, 2);
  // Correcting one record keeps all the others exactly.
  const corrected = withReadings([
    { id: 'a', work: 'paper', date: '2026-12-07', start: 600, end: 720, lux: 20 },
    { id: 'b', work: 'paper', date: '2026-12-08', start: 600, end: 720, lux: 6 }
  ]);
  assert.deepEqual(corrected.readings[0],
    { id: 'a', work: 'paper', date: '2026-12-07', start: 600, end: 720, lux: 20 });
  assert.deepEqual(corrected.readings[1],
    { id: 'b', work: 'paper', date: '2026-12-08', start: 600, end: 720, lux: 6 });
});

test('readings must name a present work, fall inside the program and carry a valid average', () => {
  const bad = [
    [{ id: 'a', work: 'ghost', date: '2026-12-07', start: 0, end: 60, lux: 1 }],
    [{ id: 'a', work: 'paper', date: '2026-12-12', start: 0, end: 60, lux: 1 }],
    [{ id: 'a', work: 'paper', date: '2026-12-07', start: 720, end: 720, lux: 1 }],
    [{ id: 'a', work: 'paper', date: '2026-12-07', start: 0, end: 60, lux: -1 }],
    [{ id: 'a', work: 'paper', date: '2026-12-07', start: 0, end: 60, lux: 1 },
      { id: 'a', work: 'paper', date: '2026-12-08', start: 0, end: 60, lux: 1 }]
  ];
  for (const readings of bad) assert.throws(() => withReadings(readings), RangeError);
});
