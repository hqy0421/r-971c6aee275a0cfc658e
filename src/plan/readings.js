import { dayNumber, programDates } from '../calendar/week.js';

const WINDOW_END = 1440;

function reading(raw, works, period, booked) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new RangeError('实测读数格式不正确');
  const { id, work, date, start, end, lux } = raw;
  if (typeof id !== 'string' || !/^[a-z0-9-]{1,30}$/.test(id) || booked.has(id)) {
    throw new RangeError('实测读数编号不合法或重复');
  }
  if (!works.has(work)) throw new RangeError('实测读数引用了不存在的展品');
  dayNumber(date);
  const program = programDates(period);
  const first = program[0].date, last = program.at(-1).date;
  if (date < first || date > last) throw new RangeError('实测读数须落在展期内');
  if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end > WINDOW_END || end <= start) {
    throw new RangeError('实测时段须在同一天内且结束晚于开始');
  }
  if (!Number.isFinite(lux) || lux < 0 || lux > 10000) {
    throw new RangeError('实测平均照度须在 0 至 10000 lx 之间');
  }
  return { id, work, date, start, end, lux };
}

export function normalizeReadings(raw, works, period) {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 200) throw new RangeError('实测读数最多 200 条');
  const booked = new Map();
  const occupied = new Map();
  const result = raw.map(item => {
    const record = reading(item, works, period, booked);
    booked.set(record.id, record);
    const key = record.work + '/' + record.date;
    const windows = occupied.get(key) ?? [];
    // A different reading may not cover any minute already measured.
    if (windows.some(window => record.start < window.end && record.end > window.start)) {
      throw new RangeError('同一展品在同一天有两段实测读数重叠，本次写入未保存');
    }
    windows.push({ start: record.start, end: record.end });
    occupied.set(key, windows);
    return record;
  });
  return result;
}

export function readingsFor(readings, workId, date) {
  return readings.filter(record => record.work === workId && record.date === date);
}
