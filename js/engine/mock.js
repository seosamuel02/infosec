// 모의고사: 시간을 재며 문제를 보고 답은 종이에 쓴다 → 모범답안을 보며 스스로 채점한다.
// 종류: 데이터의 세트(진단 32회 · 모의고사 1 · 2) · 'half'(배운 카드로 만든 반쪽) · 밖에서 풀고 점수만 적는 회차(33회)
// 진행 중인 모의고사는 state.mock에, 끝난 결과는 state.mocks에 들어간다.

import { EXAM } from '../exam.js';
import { dayStr } from './days.js';
import { applyMockAttempt } from './rules.js';
import { scoreOf, slotsOf, PASS_RATIO } from './grade.js';
import { answerSheet, patchJudge } from './session.js';
import { shuffleArray, spread } from './plan.js';
import { oneLine } from './questions.js';

export const PASS_PCT = EXAM.passPct;
export const TARGET_PCT = EXAM.targetPct;
const HALF = { s: 12, e: 2, minutes: 75 };
const TYPES = ['s', 'e', 'c'];

const outsideOf = (id) => (Object.prototype.hasOwnProperty.call(EXAM.outside, id) ? EXAM.outside[id] : null);

export function mockInfo(core, id) {
  const set = core.sets.find((s) => s.id === id);
  if (set) return { label: set.label, desc: set.desc, minutes: set.minutes, kind: 'set' };
  const out = outsideOf(id);
  if (out) return { label: out.label, desc: `${out.site}에서 직접 풀고 점수만 적어요`, minutes: EXAM.examMinutes, kind: 'outside', url: out.url, site: out.site };
  if (id === 'half') return { label: '반쪽 모의고사', desc: '배운 카드에서 단답 12문항과 서술 2문항', minutes: HALF.minutes, kind: 'half' };
  return null;
}

// 고를 수 있는 모의고사 id. 순서는 일정 순서
export const mockIds = (core) => EXAM.mocks.map((m) => m.id).filter((id) => mockInfo(core, id));

const lastOf = (core, id) => core.state.mocks.filter((m) => m.variant === id).at(-1) || null;

// 반쪽: 본 카드에서 단원이 고르게, 덜 외운 것이 조금 더 나오게 뽑는다.
function composeHalf(core) {
  const pick = (t, n) => {
    const pool = shuffleArray(core.qs.filter((q) => q.t === t && (core.state.items[q.key]?.seenCount || 0) > 0), core.random);
    const byUnit = new Map();
    for (const q of pool) (byUnit.get(q.unit) || byUnit.set(q.unit, []).get(q.unit)).push(q);
    for (const list of byUnit.values()) list.sort((a, b) => core.state.items[b.key].lapses - core.state.items[a.key].lapses);
    const out = [];
    for (let i = 0; out.length < n && i < pool.length; i++) for (const list of byUnit.values()) if (list[i] && out.length < n) out.push(list[i].key);
    return out;
  };
  return [...spread(core, pick('s', HALF.s)), ...pick('e', HALF.e)];
}

function keysFor(core, id) {
  const info = mockInfo(core, id);
  if (!info || info.kind === 'outside') return [];
  return info.kind === 'set' ? core.sets.find((s) => s.id === id).keys.slice() : composeHalf(core);
}

export function mockPlan(core, id) {
  const info = mockInfo(core, id);
  const keys = keysFor(core, id);
  const last = lastOf(core, id);
  const count = Object.fromEntries(TYPES.map((t) => [t, keys.filter((k) => core.byKey.get(k).t === t).length]));
  const enough = info.kind === 'half' ? count.s >= HALF.s && count.e >= HALF.e : keys.length > 0;
  return {
    variant: id, label: info.label, desc: info.desc, kind: info.kind, url: info.url || null, site: info.site || null,
    total: keys.length, count, limitMs: info.minutes * 60000, ready: info.kind === 'outside' || enough,
    done: last ? { id: last.id, pct: last.pct, day: dayStr(last.day) } : null,
  };
}

export function startMockData(core, id) {
  const plan = mockPlan(core, id);
  if (!plan.ready || plan.kind === 'outside') return null;
  const keys = keysFor(core, id);
  const ts = core.ts();
  return {
    id: `m${ts.toString(36)}${Math.floor(core.random() * 46656).toString(36)}`,
    variant: id,
    phase: 'solve', // solve 풀이(종이) → grade 채점
    startedAt: ts,
    solvedAt: null,
    limitMs: plan.limitMs,
    idx: null, // 지금 보고 있는 문항
    at: null, // 그 문항을 보기 시작한 시각
    pick: null, // 고른 실무 문항
    q: keys.map((key) => ({ key, timeMs: 0, j: null })),
  };
}

const zero = () => ({ got: 0, max: 0, n: 0 });

// 저장된 결과 → 화면에 주는 결과
export function resultView(core, r, full = true) {
  const info = mockInfo(core, r.variant);
  const base = {
    id: r.id, variant: r.variant, label: info ? info.label : '모의고사', outside: r.outside === true, day: dayStr(r.day),
    startedAt: r.startedAt, endedAt: r.endedAt, durationMs: r.durationMs, limitMs: r.limitMs, over: r.over === true,
    got: r.got, max: r.max, pct: r.pct, passPct: PASS_PCT, targetPct: TARGET_PCT, byType: r.byType, added: r.added || 0,
  };
  if (!full) return base;
  return {
    ...base,
    items: r.items.map((i, index) => {
      const q = core.byKey.get(i.key);
      return { index, qid: i.key, no: q ? q.no : null, t: q ? q.t : 's', stem: q ? oneLine(q) : '', got: i.got, max: i.max, ok: i.ok };
    }),
  };
}

// 밖에서 푼 회차의 점수를 적는다. got: { s, e, c }
export function saveOutside(core, id, got) {
  const info = mockInfo(core, id);
  if (!info || info.kind !== 'outside') return null;
  const ts = core.ts();
  const byType = {};
  let sum = 0;
  let all = 0;
  for (const t of TYPES) {
    const max = EXAM.points[t] * EXAM.counts[t];
    const v = Math.max(0, Math.min(max, Math.round((Number(got[t]) || 0) * 2) / 2));
    byType[t] = { got: v, max, n: EXAM.counts[t] };
    sum += v;
    all += max;
  }
  const r = {
    id: `x${ts.toString(36)}`, variant: id, outside: true, day: core.day, startedAt: ts, endedAt: ts, durationMs: null, limitMs: info.minutes * 60000,
    over: false, got: sum, max: all, pct: Math.round((sum / all) * 1000) / 10, byType, items: [], added: 0,
  };
  core.state.mocks.push(r);
  core.save();
  return resultView(core, r);
}

export function openMock(core, data) {
  const live = () => core.state.mock === data;
  const endsAt = data.startedAt + data.limitMs;
  const row = (i) => data.q[i];
  const qOf = (i) => core.byKey.get(row(i).key);

  function settleTime() {
    const now = core.ts();
    if (data.phase === 'solve' && data.idx != null && data.at != null) row(data.idx).timeMs += Math.max(0, now - data.at);
    data.at = now;
  }

  function check(i) {
    if (!Number.isInteger(i) || i < 0 || i >= data.q.length) throw core.error('bad-index', `없는 문항 번호: ${i}`);
  }

  // 실무는 고른 하나만 채점한다.
  const cases = () => data.q.map((_, i) => i).filter((i) => qOf(i).t === 'c');
  const graded = () => data.q.map((_, i) => i).filter((i) => qOf(i).t !== 'c' || row(i).key === data.pick);

  function view(i) {
    const q = qOf(i);
    const out = { index: i, ...core.face(q), picked: q.t === 'c' ? data.pick === q.key : null, choices: q.t === 'c' ? cases().length : 0 };
    if (data.phase !== 'grade') return out;
    const j = (row(i).j ||= blank(q));
    const s = scoreOf(q, j);
    return { ...out, ...answerSheet(core, q, j), got: s.got, max: s.max, ok: s.ratio >= PASS_RATIO - 1e-9 };
  }

  // 종이에 쓴 답이라 자동 채점이 없다. 모두 꺼 둔 채 맞은 것만 누르게 한다. 순서 없이 쓰는 문항도 답마다 한 칸씩 보여 준다.
  const blank = (q) => ({
    c: Array.from({ length: q.cellsAny ? q.cells.length : slotsOf(q) }, (_, k) => ({ s: 'blank', g: '', m: k, w: null, o: null })),
    i: q.ideas.map(() => ({ n: 0, d: 0 })),
    t: '',
    bad: 0,
  });

  // 채점표에서 하나라도 눌렀는가(문항을 띄우기만 해도 빈 채점표가 생기므로 표가 있는지로는 알 수 없다)
  const marked = (j) => !!j && (j.c.some((x) => x.o != null) || j.i.some((x) => x.n || x.d) || !!j.bad);

  function submit() {
    if (!live() || data.phase !== 'grade') return null;
    core.tick();
    const day = core.day;
    const ts = core.ts();
    const byType = {};
    const items = [];
    let added = 0;
    const chosen = new Set(graded());
    data.q.forEach((r, i) => {
      const q = core.byKey.get(r.key);
      if (!q) return;
      const fresh = q.set != null && !core.state.added[q.key];
      if (!chosen.has(i)) {
        // 고르지 않은 실무 문항도 배울 거리라 카드로 넣는다.
        if (fresh) {
          core.state.added[q.key] = ts;
          added += 1;
        }
        return;
      }
      const s = scoreOf(q, r.j || blank(q));
      const ok = s.ratio >= PASS_RATIO - 1e-9;
      const t = (byType[q.t] ||= zero());
      t.got += s.got;
      t.max += s.max;
      t.n += 1;
      items.push({ key: r.key, got: s.got, max: s.max, ok, timeMs: r.timeMs });
      if (!fresh && core.studyKeys.has(q.key)) {
        applyMockAttempt(core.item(q.key), { mode: 'mock', correct: ok, marked: false, selectedId: String(s.got), latencyMs: r.timeMs, order: '', ts, today: day });
      } else if (fresh && !ok) {
        core.state.added[q.key] = ts; // 틀린 문항만 학습 카드로 들어온다
        added += 1;
      }
    });
    const got = items.reduce((a, x) => a + x.got, 0);
    const max = items.reduce((a, x) => a + x.max, 0);
    const solvedAt = data.solvedAt ?? ts;
    const result = {
      id: data.id, variant: data.variant, day, startedAt: data.startedAt, endedAt: ts, durationMs: solvedAt - data.startedAt, limitMs: data.limitMs,
      over: solvedAt > endsAt, got, max, pct: max ? Math.round((got / max) * 1000) / 10 : 0, byType, items, added,
    };
    core.state.mocks.push(result);
    core.state.mock = null;
    core.refreshStudy();
    core.afterAttempt();
    core.save();
    return resultView(core, result);
  }

  return {
    info: () => ({
      id: data.id, variant: data.variant, label: mockInfo(core, data.variant)?.label || '모의고사', phase: data.phase,
      total: data.q.length, limitMs: data.limitMs, startedAt: data.startedAt, endsAt, index: data.idx, pick: data.pick, cases: cases(),
    }),
    // 시간이 끝나도 화면을 닫지 않는다(음수 = 넘긴 시간). 종이에 쓰던 답을 마저 쓰고 채점하러 간다.
    remainingMs: () => endsAt - core.ts(),
    goto(i) {
      if (!live()) return null;
      check(i);
      settleTime();
      data.idx = i;
      core.save();
      return view(i);
    },
    choose(i) {
      if (!live()) return null;
      check(i);
      if (qOf(i).t !== 'c') return null;
      data.pick = row(i).key;
      core.save();
      return view(i);
    },
    // 풀이를 마치고 채점으로 넘어간다. 실무를 안 골랐으면 앞 문항으로 친다(시험에서도 둘 다 쓰면 앞 문항만 채점한다).
    toGrade() {
      if (!live() || data.phase === 'grade') return false;
      settleTime();
      const c = cases();
      if (c.length && data.pick == null) data.pick = row(c[0]).key;
      data.phase = 'grade';
      data.solvedAt = core.ts();
      data.idx = 0;
      core.save();
      return true;
    },
    gradeOrder: graded,
    adjust(i, patch) {
      if (!live() || data.phase !== 'grade') return null;
      check(i);
      patchJudge((row(i).j ||= blank(qOf(i))), patch);
      core.save();
      return view(i);
    },
    score() {
      let got = 0;
      let max = 0;
      for (const i of graded()) {
        const s = scoreOf(qOf(i), row(i).j || blank(qOf(i)));
        got += s.got;
        max += s.max;
      }
      return { got, max };
    },
    overview: () => {
      const on = new Set(graded());
      return data.q.map((r, index) => ({ index, t: qOf(index).t, picked: r.key === data.pick, skipped: data.phase === 'grade' && !on.has(index), seen: r.timeMs > 0 || r.j != null, touched: marked(r.j) }));
    },
    submit,
  };
}
