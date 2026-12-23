// 목록 · 문항 상세처럼 화면에 주는 읽기 전용 모양.

import { TYPE_NAME } from '../exam.js';
import { dayStr } from './days.js';
import { statusOf, STATUS_LABEL, readAttempt, inReview, MASTERED } from './rules.js';
import { answerSheet } from './session.js';
import { oneLine } from './questions.js';

export function rowOf(core, q) {
  const it = core.state.items[q.key];
  const status = statusOf(it);
  return {
    qid: q.id, no: q.no, t: q.t, typeKo: TYPE_NAME[q.t], stem: oneLine(q), topic: q.topic, unit: q.unit, unitKo: core.unitKo(q.unit),
    status, statusLabel: STATUS_LABEL[status],
    box: it ? it.box : 0,
    dueDay: it ? dayStr(it.dueDay) : null,
    leech: !!it && it.leech,
    starred: !!it && it.starred,
    doubt: !!it && it.doubt,
    lapses: it ? it.lapses : 0,
    seen: it ? it.seenCount : 0,
  };
}

export function matchesFilter(core, row, q, filter) {
  if (!filter) return true;
  if (filter.unit && q.unit !== filter.unit) return false;
  if (filter.type && q.t !== filter.type) return false;
  const it = core.state.items[q.key];
  switch (filter.status) {
    case 'new': return row.status === 'new';
    case 'learning': return row.status === 'relearn';
    case 'review': return !!it && !it.relearnPending && inReview(it);
    case 'mastered': return row.status === 'mastered';
    case 'leech': return row.leech;
    case 'starred': return row.starred;
    case 'doubt': return row.doubt;
    default: return true;
  }
}

export function questionView(core, q) {
  const it = core.state.items[q.key];
  return {
    ...core.face(q),
    ...rowOf(core, q),
    stem: q.stem,
    ...answerSheet(core, q, null),
    similar: core.similarOf(q),
    wrong: it ? it.wrongCount : 0,
    hints: it ? it.peekCount : 0,
    attempts: (it ? it.attempts : []).map((a) => {
      const r = readAttempt(a);
      return { ...r, day: dayStr(r.day), max: q.points };
    }),
    alias: Object.values(core.state.alias[q.key] || {}).flat(),
  };
}

export function unitRows(core) {
  const rows = new Map([...core.units.keys()].map((id) => [id, { unit: id, unitKo: core.unitKo(id), total: 0, seen: 0, mastered: 0 }]));
  for (const q of core.qs) {
    const row = rows.get(q.unit);
    const it = core.state.items[q.key];
    row.total += 1;
    if (it && it.seenCount > 0) row.seen += 1;
    if (it && it.box >= MASTERED && !it.relearnPending) row.mastered += 1;
  }
  return [...rows.values()].filter((r) => r.total > 0);
}
