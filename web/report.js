import { element, minuteValue } from './edit.js';

const STATUS = {
  'new-over': '新增超额', 'worse': '超额扩大', 'still-over': '仍需处理',
  'within': '额度内', 'resolved': '已回到额度内', 'removed': '已移出草稿'
};
const format = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 });

function metric(label, value, unit) {
  const node = element('span');
  node.append(element('small', label), value === null ? '—' : format.format(value) + ' ' + unit);
  return node;
}

function listing(title, entries) {
  const section = element('div');
  section.append(element('h3', title));
  const list = element('dl');
  for (const [name, value] of entries) {
    const row = element('div');
    row.append(element('dt', name), element('dd', value));
    list.append(row);
  }
  section.append(list);
  return section;
}

function dailyListing(days) {
  const section = element('div', undefined, 'report-daily');
  section.append(element('h3', '分日对账（实测 / 估算 / 合计）'));
  const board = element('div', undefined, 'daily-board');
  const head = element('div', undefined, 'daily-head');
  head.append(element('span', '日期'), element('span', '实测 lx·h'),
    element('span', '估算 lx·h'), element('span', '合计 lx·h'));
  board.append(head);
  for (const day of days) {
    const row = element('div', undefined, 'daily-row');
    const share = day.measuredMinutes ? '（' + day.measuredMinutes + ' 分实测）' : '';
    row.append(element('span', day.date),
      element('span', format.format(day.measured) + share),
      element('span', format.format(day.estimated)),
      element('span', format.format(day.dose)));
    board.append(row);
  }
  section.append(board);
  return section;
}

function clockText(minute) {
  return String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0');
}

function addDays(date, offset) {
  const time = Date.parse(date + 'T00:00:00Z') + offset * 86_400_000;
  return new Date(time).toISOString().slice(0, 10);
}

function numberField(label, value, options = {}) {
  const holder = element('label', label);
  const input = element('input');
  Object.assign(input, { type: 'number', value, step: 'any', required: true }, options);
  holder.append(input);
  return holder;
}

function timeField(label, value) {
  const holder = element('label', label);
  const input = element('input');
  Object.assign(input, { type: 'text', value, required: true, maxLength: 5, placeholder: 'hh:mm' });
  holder.append(input);
  return holder;
}

// The editor adds or replaces one reading; validation rejects a write when the
// edited window overlaps a different reading of the same work and date.
function readingEditor(workId, records, actions, period) {
  const box = element('div', undefined, 'reading-editor');
  box.append(element('h3', '实测读数（半开时段，平均总照度）'));
  const lastDay = period ? addDays(period.end, -1) : '';
  if (records.length) {
    const list = element('div', undefined, 'reading-list');
    for (const record of records) {
      const row = element('div', undefined, 'reading-row');
      const date = element('input');
      Object.assign(date, { type: 'date', value: record.date });
      const start = timeField('开始', clockText(record.start)).querySelector('input');
      const end = timeField('结束', clockText(record.end)).querySelector('input');
      const lux = numberField('平均照度（lx）', record.lux, { min: 0, max: 10000 }).querySelector('input');
      const save = element('button', '更正此条');
      const drop = element('button', '删除');
      drop.type = 'button';
      const feedback = element('span', undefined, 'reading-note');
      const fields = element('div', undefined, 'reading-fields');
      for (const [label, input] of [['日期', date], ['开始', start], ['结束', end], ['平均照度（lx）', lux]]) {
        const holder = element('label', label);
        holder.append(input);
        fields.append(holder);
      }
      save.type = 'button';
      save.onclick = () => {
        const begin = minuteValue(start.value);
        const finish = minuteValue(end.value, true);
        if (!Number.isFinite(begin) || !Number.isFinite(finish) || finish <= begin) {
          feedback.textContent = '请填写当天的开始和结束时刻（结束可填 24:00）。';
          return;
        }
        actions.replace(workId, record.id, {
          date: date.value, start: begin, end: finish, lux: lux.valueAsNumber
        });
      };
      drop.onclick = () => actions.remove(workId, record.id);
      const controls = element('div', undefined, 'reading-actions');
      controls.append(save, drop);
      row.append(fields, controls, feedback);
      list.append(row);
    }
    box.append(list);
  } else {
    box.append(element('p', '尚无实测读数，全天按当时灯路估算。', 'empty'));
  }

  const form = element('form', undefined, 'reading-add');
  const date = element('input');
  Object.assign(date, { type: 'date', value: '' });
  const start = element('input');
  Object.assign(start, { type: 'text', value: '12:00', maxLength: 5, placeholder: 'hh:mm' });
  const end = element('input');
  Object.assign(end, { type: 'text', value: '12:30', maxLength: 5, placeholder: 'hh:mm' });
  const lux = element('input');
  Object.assign(lux, { type: 'number', step: 'any', min: 0, max: 10000 });
  const add = element('button', '添加读数', 'primary');
  add.type = 'submit';
  const fields = element('div', undefined, 'reading-fields');
  for (const [label, input] of [['日期', date], ['开始', start], ['结束', end], ['平均照度（lx）', lux]]) {
    const holder = element('label', label);
    holder.append(input);
    fields.append(holder);
  }
  form.append(fields, add);
  if (period) date.min = period.start;
  form.onsubmit = event => {
    event.preventDefault();
    const begin = minuteValue(start.value);
    const finish = minuteValue(end.value, true);
    const validDate = date.value && (!period || date.value >= period.start && date.value <= lastDay);
    if (!validDate || !Number.isFinite(begin) || !Number.isFinite(finish) || finish <= begin) {
      date.setCustomValidity('请填写展期内完整且结束晚于开始的时段。');
      date.reportValidity();
      date.setCustomValidity('');
      return;
    }
    actions.add(workId, { date: date.value, start: begin, end: finish, lux: lux.valueAsNumber });
  };
  box.append(form);
  return box;
}

export function showReport(container, summary, plan, rows, actions) {
  const sourceName = new Map([['ambient', '环境光'], ...plan.lamps.map(lamp => [lamp.id, lamp.label])]);
  const screenName = new Map(plan.screens.map(screen => [screen.id, screen.label]));
  const opened = new Set([...container.querySelectorAll('details[open]')].map(node => node.dataset.work));
  container.replaceChildren();
  const flagged = rows.filter(row => row.reallocate).length;
  summary.textContent = flagged ? flagged + ' 件待处理' : '当前无超额展品';

  for (const row of rows) {
    const details = element('details', undefined, 'report-entry');
    details.dataset.work = row.id;
    details.open = opened.has(row.id);
    const header = element('summary');
    const status = element('span', STATUS[row.status], 'status-pill');
    if (row.reallocate) status.classList.add('over');
    header.append(element('strong', row.label), status,
      metric('试灯照度', row.current?.lux ?? null, 'lx'),
      metric('草稿累计', row.current?.total ?? null, 'lx·h'),
      metric('剩余额度', row.current?.remaining ?? null, 'lx·h'));
    details.append(header);

    if (row.current) {
      const { current, previous, delta } = row;
      const breakdown = current.sources.map(source => {
        const path = current.instant.find(entry => entry.id === source.id);
        const blocked = path?.screens.map(id => screenName.get(id)).join('、');
        const label = sourceName.get(source.id) + (blocked ? ' · ' + blocked : '');
        return [label, format.format(source.dose) + ' lx·h'];
      });
      const doses = [
        ['展期额度', format.format(current.limit) + ' lx·h'],
        ['既往额度', format.format(current.prior) + ' lx·h'],
        ['实测累计', format.format(current.measured) + ' lx·h'],
        ['估算累计', format.format(current.estimated) + ' lx·h'],
        ['保存版累计', previous ? format.format(previous.total) + ' lx·h' : '—'],
        ['累计变化', delta === null ? '—' : (delta > 0 ? '+' : '') + format.format(delta) + ' lx·h'],
        ...breakdown
      ];
      const readings = (plan.readings ?? []).filter(record => record.work === row.id);
      const body = element('div', undefined, 'report-detail');
      body.append(
        listing('剂量与光路', doses),
        dailyListing(current.daily),
        readingEditor(row.id, readings, actions, plan.period)
      );
      details.append(body);
    }
    container.append(details);
  }
  if (!rows.length) container.append(element('p', '将展品放到平面后可在此核对曝光。', 'empty'));
}
