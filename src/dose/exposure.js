import { AMBIENT, hoursBySource, levelsAt, programDates, programWeek } from '../calendar/week.js';
import { lightPath } from '../optics/beams.js';

function evaluatePaths(plan, work) {
  const sources = [{ id: AMBIENT, rawLux: plan.ambient, transmission: 1, screens: [] }];
  for (const lamp of plan.lamps) {
    const path = lightPath(lamp, work, plan.screens);
    if (path) sources.push({ id: lamp.id, ...path });
  }
  return sources;
}

// Estimated illuminance-hours that the routes in force would have produced
// inside each measured window. Rules for one source never overlap on a weekday,
// so intersecting every rule with every window is exact.
function coveredEstimate(rules, readings, fullLux) {
  const covered = new Map();
  for (const id of fullLux.keys()) covered.set(id, 0);
  for (const record of readings) {
    for (const rule of rules) {
      const overlap = Math.max(0, Math.min(record.end, rule.end) - Math.max(record.start, rule.start));
      if (!overlap) continue;
      const lux = fullLux.get(rule.target);
      if (lux) covered.set(rule.target, covered.get(rule.target) + lux * overlap * rule.level / 60);
    }
  }
  return covered;
}

function coveredMinutes(readings) {
  return readings.reduce((sum, record) => sum + record.end - record.start, 0);
}

// A measured record fixes the average total illuminance inside its half-open
// window. Every minute outside any record still follows the lamp routes in
// force at that minute, so the day is measured and estimated parts added.
function measureDay(weekDayRules, readings, fullLux) {
  const measured = readings.reduce((sum, record) => sum + record.lux * (record.end - record.start) / 60, 0);
  const estimatedFull = hoursBySource(weekDayRules);
  const covered = coveredEstimate(weekDayRules, readings, fullLux);
  const totals = new Map();
  for (const [id, hours] of estimatedFull) {
    if (!fullLux.has(id)) continue;
    totals.set(id, fullLux.get(id) * hours - (covered.get(id) ?? 0));
  }
  let estimated = 0;
  for (const value of totals.values()) estimated += value;
  return { measured, estimated, totals };
}

export function evaluateDose(plan, clock) {
  const week = programWeek(plan.rules);
  const levels = clock ? levelsAt(week, clock.date, clock.minute) : null;
  const days = programDates(plan.period).map(day => ({
    date: day.date,
    weekday: day.weekday,
    hours: hoursBySource(week[day.weekday])
  }));

  return plan.works.map(work => {
    const paths = evaluatePaths(plan, work).map(path => ({
      ...path, fullLux: path.rawLux * path.transmission
    }));
    const fullLux = new Map(paths.map(path => [path.id, path.fullLux]));
    const totals = new Map(paths.map(path => [path.id, 0]));
    let measuredTotal = 0;
    const daily = days.map(day => {
      const readings = plan.readings.filter(record => record.work === work.id && record.date === day.date);
      if (!readings.length) {
        let dose = 0;
        for (const path of paths) {
          const contribution = path.fullLux * (day.hours.get(path.id) ?? 0);
          dose += contribution;
          totals.set(path.id, totals.get(path.id) + contribution);
        }
        return { date: day.date, measured: 0, estimated: dose, dose, measuredMinutes: 0 };
      }
      const part = measureDay(week[day.weekday], readings, fullLux);
      for (const [id, dose] of part.totals) totals.set(id, totals.get(id) + dose);
      measuredTotal += part.measured;
      const dose = part.measured + part.estimated;
      return {
        date: day.date, measured: part.measured, estimated: part.estimated, dose,
        measuredMinutes: coveredMinutes(readings)
      };
    });
    const planned = daily.reduce((sum, day) => sum + day.dose, 0);
    const total = work.prior + planned;
    const instant = levels ? paths.map(path => ({
      ...path,
      level: levels.get(path.id) ?? 0,
      lux: path.fullLux * (levels.get(path.id) ?? 0)
    })) : [];
    return {
      id: work.id, label: work.label, prior: work.prior, limit: work.limit,
      planned, measured: measuredTotal, estimated: planned - measuredTotal,
      total, remaining: work.limit - total, daily,
      sources: Array.from(totals, ([id, dose]) => ({ id, dose })),
      instant,
      lux: instant.reduce((sum, path) => sum + path.lux, 0)
    };
  });
}
