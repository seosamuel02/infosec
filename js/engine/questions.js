// 카드 데이터 정규화. cards.json의 모양을 엔진 안에서 쓰는 모양으로 바꾸고, 틀린 카드는 까닭과 함께 빼 둔다.

import { EXAM } from '../exam.js';

const text = (v) => (typeof v === 'string' ? v : v == null ? '' : String(v));
const list = (v) => (Array.isArray(v) ? v : []);
const TYPE = { short: 's', essay: 'e', case: 'c' };

export function unwrapQuestions(input) {
  if (Array.isArray(input)) return { list: input, meta: null };
  if (input && Array.isArray(input.cards)) return { list: input.cards, meta: input.meta ?? null };
  return { list: null, meta: null };
}

const strings = (v) => list(v).map(text).filter((s) => s.trim());

function normalizeOne(raw) {
  if (!raw || typeof raw !== 'object') return { problem: 'not-object' };
  const id = text(raw.id).trim();
  if (!id) return { problem: 'no-id' };
  const t = TYPE[raw.type];
  if (!t) return { problem: 'bad-type' };
  if (!text(raw.q).trim()) return { problem: 'no-question' };

  const cells = list(raw.cells).map((c) => ({
    label: text(c && c.label),
    answer: text(c && c.answer),
    also: strings(c && c.also),
    confuse: strings(c && c.confuse),
    exact: !!(c && c.exact === true),
  }));
  if (cells.some((c) => !c.answer.trim())) return { problem: 'empty-cell' };
  const ideas = list(raw.ideas).map((x) => ({
    part: text(x && x.part),
    name: text(x && x.name),
    also: strings(x && x.also),
    desc: text(x && x.desc).trim(),
    must: !!(x && x.must === true),
  }));
  if (ideas.some((x) => !x.name.trim())) return { problem: 'empty-idea' };
  if (t === 's' ? !cells.length : t === 'e' ? !ideas.length : !cells.length && !ideas.length) return { problem: 'nothing-to-grade' };
  const any = (v, n) => (Number.isInteger(v) && v > 0 && v <= n ? v : 0);

  // 기출 번호 'r31-04' → 회차와 번호
  const rounds = strings(raw.src)
    .map((s) => /^r(\d+)-(\d+)/.exec(s))
    .filter(Boolean)
    .map((m) => ({ round: +m[1], no: +m[2] }))
    .sort((a, b) => b.round - a.round);

  return {
    question: {
      id,
      key: id,
      no: 0,
      index: 0,
      t,
      points: EXAM.points[t],
      unit: text(raw.unit).trim() || 'etc',
      topic: text(raw.topic).trim(),
      stem: text(raw.q).trim(),
      cells,
      cellsAny: any(raw.cellsAny, cells.length),
      ideas,
      ideasAny: any(raw.ideasAny, ideas.length),
      model: text(raw.model).trim(),
      why: text(raw.why).trim(),
      tip: text(raw.tip).trim(),
      note: text(raw.note).trim(),
      rounds,
      extra: raw.extra === true, // 여유 카드: 핵심 카드를 다 본 뒤에 나온다
      set: text(raw.set).trim() || null, // 모의고사 세트의 카드. 그 회차를 풀기 전에는 학습 · 목록에 나오지 않는다
      rev: raw.rev == null || raw.rev === '' ? 1 : raw.rev,
      similar: strings(raw.similar),
    },
  };
}

// → { all, byKey, units, sets, problems, meta }
//   all   전체 카드(학습 카드는 투입 순서, 그 뒤에 모의고사 카드)
//   sets  모의고사 세트 [{ id, label, desc, minutes, keys }]
export function normalizeQuestions(input) {
  const { list: rawList, meta } = unwrapQuestions(input);
  const all = [];
  const byKey = new Map();
  const problems = [];
  const units = new Map();
  if (!rawList) return { all, byKey, units, sets: [], problems: [{ id: null, problem: 'not-a-list' }], meta };

  for (const raw of rawList) {
    const r = normalizeOne(raw);
    const id = raw && typeof raw === 'object' ? raw.id ?? null : null;
    if (r.problem) problems.push({ id, problem: r.problem });
    else if (byKey.has(r.question.key)) problems.push({ id, problem: 'duplicate-id' });
    else {
      r.question.index = all.length;
      r.question.no = all.length + 1;
      all.push(r.question);
      byKey.set(r.question.key, r.question);
    }
  }
  for (const u of list(meta && meta.units)) if (u && u.id != null) units.set(String(u.id), { id: String(u.id), ko: text(u.ko) || String(u.id) });
  for (const q of all) if (!units.has(q.unit)) units.set(q.unit, { id: q.unit, ko: q.unit });
  // 비슷한 카드는 양쪽에서 이어지게 하고, 없는 카드는 뺀다.
  for (const q of all) q.similar = q.similar.filter((k) => k !== q.key && byKey.has(k));
  for (const q of all) for (const k of q.similar) if (!byKey.get(k).similar.includes(q.key)) byKey.get(k).similar.push(q.key);

  const sets = list(meta && meta.sets)
    .filter((s) => s && s.id != null)
    .map((s) => ({
      id: String(s.id), label: text(s.label) || String(s.id), desc: text(s.desc),
      minutes: Number.isFinite(s.minutes) ? s.minutes : EXAM.examMinutes,
      keys: all.filter((q) => q.set === String(s.id)).map((q) => q.key),
    }))
    .filter((s) => s.keys.length);
  return { all, byKey, units, sets, problems, meta };
}

export function matchesQuery(q, query) {
  const needle = text(query).trim().toLowerCase();
  if (!needle) return true;
  if (String(q.no) === needle || q.key === needle) return true;
  if (!q.hay) {
    q.hay = [q.stem, q.topic, q.model, ...q.cells.flatMap((c) => [c.answer, ...c.also]), ...q.ideas.flatMap((i) => [i.name, i.desc])].join('\n').toLowerCase();
  }
  return q.hay.includes(needle);
}

// 목록에 쓰는 한 줄 글: 코드 묶음을 빼고 줄바꿈을 빈칸으로 바꾼다.
export function oneLine(q) {
  return q.stem.replace(/```[\s\S]*?```/g, ' ').replace(/\s+/g, ' ').trim();
}
