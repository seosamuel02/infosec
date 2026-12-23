// 오늘 할 일: 하루 새 카드 몫, 복습 · 다시 · 한 바퀴 목록, 세션 조립, 예상 시간.
// 단답은 30초, 실무는 10분처럼 카드마다 걸리는 시간이 크게 달라 문항 수가 아니라 시간으로 나눈다.
// 날짜(공부 시작일 · 새 카드 마감 · 한 바퀴 · 모의고사 · 최종 점검)는 exam.js에서 읽는다(scheduleOf).

import { EXAM } from '../exam.js';
import { dayStr, parseDay, parseExamAt } from './days.js';
import { SESSION_SIZES, ALL_MINUTES } from './state.js';
import { MASTERED, inReview } from './rules.js';

export const WARMUP_MINUTES = 20; // 시험 날 아침 워밍업
export const FINAL_MINUTES = 40; // 최종 점검(D-1)

const DEFAULT_EXAM = parseExamAt(EXAM.examAt);
const STUDY_START = parseDay(EXAM.studyStart);
const before = (s) => DEFAULT_EXAM.day - parseDay(s);
// 시험일에서 며칠 전인지(D-n). 설정에서 시험 날짜를 옮기면 이 간격을 지킨 채 따라 옮겨 간다.
const BEFORE_EXAM = Object.freeze({
  busy: before(EXAM.busyFrom),
  intakeEnd: before(EXAM.intakeEnd),
  sweep: before(EXAM.sweepStart),
  final: before(EXAM.finalCheck),
  mocks: EXAM.mocks.map((m) => ({ id: m.id, d: before(m.day) })),
});

// 지금 쓰는 시험 일시(설정에서 바꿨으면 그 값, 아니면 exam.js).
export function examAtOf(state) {
  return (parseExamAt(state.settings.examAt) || DEFAULT_EXAM).text;
}

export function examDayOf(state) {
  return (parseExamAt(state.settings.examAt) || DEFAULT_EXAM).day;
}

// 이 기록의 일정(학습일 번호)
export function scheduleOf(state) {
  const exam = examDayOf(state);
  const intakeEnd = exam - BEFORE_EXAM.intakeEnd;
  return {
    exam,
    start: Math.min(STUDY_START, intakeEnd),
    busy: exam - BEFORE_EXAM.busy,
    intakeEnd,
    sweep: exam - BEFORE_EXAM.sweep,
    sweepEnd: exam - 2,
    final: exam - BEFORE_EXAM.final,
    mocks: BEFORE_EXAM.mocks.map((m) => ({ id: m.id, day: exam - m.d })),
  };
}

export function isRestDay(state, day) {
  return state.settings.restDays.some((s) => parseDay(s) === day);
}

//   before 공부 시작 전 · intake 새 카드 투입 · polish 다지기(마감 뒤) · sweep 전체 한 바퀴 · final 최종 점검 · examDay 시험일 · after 시험 뒤
export function phaseOf(sc, day) {
  if (day > sc.exam) return 'after';
  if (day === sc.exam) return 'examDay';
  if (day >= sc.final) return 'final';
  if (day >= sc.sweep) return 'sweep';
  if (day > sc.intakeEnd) return 'polish';
  if (day >= sc.start) return 'intake';
  return 'before';
}

// 그날 권하는 모의고사의 id, 없으면 null
export const mockOn = (sc, day) => sc.mocks.find((m) => m.day === day)?.id ?? null;

// 학습일 번호 → '3월 21일'
const md = (n) => {
  const s = dayStr(n);
  return `${Number(s.slice(5, 7))}월 ${Number(s.slice(8))}일`;
};

export function guideOf(state, day, unseen = 0) {
  const sc = scheduleOf(state);
  switch (phaseOf(sc, day)) {
    case 'before':
      return `${md(sc.start)}부터 공부 시작 · 미리 풀어도 돼요`;
    case 'intake':
      return unseen > 0 ? `${md(sc.intakeEnd)}까지 새 카드를 넣어요` : '새 카드는 모두 봤어요 · 복습을 이어 가요';
    case 'polish':
      return unseen > 0 ? `남은 새 카드 ${unseen}장 먼저 · ${md(sc.sweep)}부터 전체 한 바퀴` : `복습과 약점 연습 · ${md(sc.sweep)}부터 전체 한 바퀴`;
    case 'sweep':
      return `${md(sc.sweepEnd)}까지 외운 카드도 모두 한 번씩`;
    case 'final':
      return '오늘은 최종 점검 · 최근 틀린 카드만';
    case 'examDay':
      return `아침 ${WARMUP_MINUTES}분만 보고 앱을 닫아요`;
    default:
      return '시험일이 지났어요';
  }
}

// ── 시간 ──

// 기록이 쌓이기 전에 쓰는 가정값(11번 문서 2.1). 해설 읽는 시간까지 넣은 값이다.
const DEFAULT_PACE = {
  s: { new: 60000, review: 27000, reask: 21000, missNew: 0.5, missReview: 0.25 },
  e: { new: 300000, review: 90000, reask: 60000, missNew: 0.7, missReview: 0.35 },
  c: { new: 600000, review: 240000, reask: 240000, missNew: 0.8, missReview: 0.4 },
};
const ENOUGH = { s: 30, e: 12, c: 6 }; // 이만큼 쌓이면 실제로 걸린 시간을 쓴다

function median(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

export function paceOf(state) {
  const out = {};
  for (const t of ['s', 'e', 'c']) {
    const d = DEFAULT_PACE[t];
    const get = (name) => state.timing[`${t}.${name}`] || [];
    const ms = (name) => (get(name).length >= ENOUGH[t] ? median(get(name)) : d[name]);
    const rate = (name) => (get(name).length >= ENOUGH[t] ? get(name).reduce((a, b) => a + b, 0) / get(name).length : d[name]);
    out[t] = { new: ms('new'), review: ms('review'), reask: ms('reask'), missNew: rate('missNew'), missReview: rate('missReview') };
  }
  return out;
}

// 카드 한 장에 걸릴 시간. 틀려서 오늘 다시 나올 몫까지 넣는다(실무는 다음 날로 미루므로 뺀다).
export function costOf(core, pace, key, kind) {
  const t = core.byKey.get(key).t;
  const p = pace[t];
  const again = t === 'c' ? 0 : p.reask;
  if (kind === 'new') return p.new + p.missNew * again;
  if (kind === 'review') return p.review + p.missReview * again;
  return p.reask;
}

const sum = (keys, f) => keys.reduce((a, k) => a + f(k), 0);
export const toMinutes = (ms) => (ms > 0 ? Math.max(1, Math.round(ms / 60000)) : 0);

// 하루 공부 시간(ms). 3월부터는 두 배로 잡는다(1~2월 30분, 3월부터 1시간. 사용자 결정 12-23)
export function dayTarget(core, sc, day) {
  return core.state.settings.dailyMinutes * 60000 * (day >= sc.busy ? 2 : 1);
}

// ── 오늘의 대기열 ──

const isNew = (it) => !it || (it.box === 0 && !it.relearnPending);
const isDue = (it, day) => inReview(it) && it.dueDay != null && it.dueDay <= day && it.lastAttemptDay !== day;

// 이 카드가 오늘 '한 바퀴'로 처음 풀린 것인가(예정에 없는 첫 시도이고, 한 바퀴를 시작한 뒤로 그 전에는 푼 적이 없다)
function sweptToday(it, day, from) {
  if (it.lastAttemptDay !== day) return false;
  const first = it.attempts.find((a) => a[1] >= from);
  return !!first && first[1] === day && first[3] === 'practice';
}

//   unseen  아직 안 본 카드(투입 순서. 여유 카드는 뒤에) · seenNow 오늘 처음 본 카드 · coreLeft 안 본 카드 가운데 핵심 카드 수
//   carry   '오늘 다시'가 남은 카드(먼저 틀린 것부터)
//   due     오늘 복습할 카드(단 낮은 순 → 예정일 이른 순 → 많이 틀린 순)
//   reviewed 오늘 이미 복습한 카드 · sweep 한 바퀴에서 아직 안 푼 카드 · swept 오늘 한 바퀴로 푼 수
export function scanDay(core) {
  const { state, day } = core;
  const sc = scheduleOf(state);
  const lap = day >= sc.sweep && day <= sc.sweepEnd;
  const unseen = [];
  const reviewed = [];
  let coreLeft = 0;
  const seenNow = [];
  const carry = [];
  const due = [];
  const sweep = [];
  let swept = 0;
  const items = state.items;
  for (const key of core.intake) {
    const it = items[key];
    if (isNew(it)) {
      unseen.push(key);
      if (!core.byKey.get(key).extra) coreLeft += 1;
      continue;
    }
    if (it.firstDay === day) seenNow.push(key);
    else if (it.lastAttemptDay === day && it.attempts.some((a) => a[1] === day && a[3] === 'review')) reviewed.push(key);
    if (it.relearnPending) carry.push(key);
    else if (isDue(it, day)) due.push(key);
    else if (lap && (it.lastAttemptDay ?? 0) < sc.sweep) sweep.push(key);
    if (lap && sweptToday(it, day, sc.sweep)) swept += 1;
  }
  carry.sort((a, b) => (items[a].relearnAt ?? 0) - (items[b].relearnAt ?? 0));
  due.sort((a, b) => items[a].box - items[b].box || items[a].dueDay - items[b].dueDay || items[b].lapses - items[a].lapses);
  // 오래 안 본 카드부터 돌아본다.
  sweep.sort((a, b) => (items[a].lastAttemptDay ?? 0) - (items[b].lastAttemptDay ?? 0) || items[b].lapses - items[a].lapses);
  return { unseen, seenNow, coreLeft, carry, due, reviewed, sweep, swept, introduced: seenNow.length };
}

// ── 새 카드 몫 ──

// 새 카드를 나눌 때 그날의 무게. 쉬는 날 · 시작 전은 0이다.
export function dayShare(core, sc, day) {
  if (day < sc.start || isRestDay(core.state, day)) return 0;
  return day >= sc.busy ? 2 : 1;
}

// 하루 시간에서 새 카드에 쓸 수 있는 몫. 더 쓰면 며칠 뒤 복습이 하루 시간을 넘긴다(석 달 치 모의 실행으로 골랐다. dev-kit run_sim.mjs)
const NEW_SHARE = 0.55;

// 마감까지 핵심 카드를 다 보려면 그날 적어도 써야 하는 시간(ms). remaining = 그날을 시작할 때 남은 핵심 카드에 드는 시간
export function newBudget(core, sc, day, remaining) {
  if (day > sc.exam || day < sc.start) return 0;
  if (day >= sc.final) return remaining; // 전날 · 당일에도 남아 있으면 모두 보여 준다(CCSA 때 정한 것과 같게)
  const end = day <= sc.intakeEnd ? sc.intakeEnd : sc.sweepEnd;
  const share = dayShare(core, sc, day);
  if (!share) return 0;
  let total = 0;
  for (let d = day; d <= end; d++) total += dayShare(core, sc, d);
  return (remaining * share) / total;
}

// 하루 새 카드 상한(장). 전날과 당일에는 남은 수까지 연다.
export function capOf(core, sc, day, remaining) {
  const cap = core.state.settings.newCapPerDay;
  return day >= sc.final && day <= sc.exam ? Math.max(cap, remaining) : cap;
}

// 하루 새 카드 수. 매일 다시 계산하므로 하루를 쉬면 남은 날에 나뉜다.
export function quotaFor(core, scan, pace = paceOf(core.state)) {
  const { state, day } = core;
  const sc = scheduleOf(state);
  const cost = (k) => costOf(core, pace, k, 'new');
  const isCore = (k) => !core.byKey.get(k).extra;
  const list = [...scan.seenNow, ...scan.unseen]; // 오늘 시작할 때 남아 있던 새 카드
  // 하루 시간에서 복습을 뺀 만큼 새 카드를 넣는다. 마감까지 핵심 카드를 다 보는 데 모자라면 그만큼은 더 넣는다.
  // 복습은 오늘 이미 한 것까지 세어, 푸는 동안 새 카드 수가 늘었다 줄었다 하지 않게 한다.
  const must = newBudget(core, sc, day, sum(list.filter(isCore), cost));
  const target = dayTarget(core, sc, day);
  const spent = sum([...scan.due, ...scan.reviewed], (k) => costOf(core, pace, k, 'review'));
  const open = dayShare(core, sc, day) > 0 && day <= sc.intakeEnd; // 새 카드를 넣는 기간의 쉬지 않는 날
  const budget = Math.max(must, open ? Math.min(target * NEW_SHARE, target - spent) : 0);
  const cap = capOf(core, sc, day, list.length);
  // 앞에서부터 시간이 찰 때까지. 긴 카드가 걸려 하루가 비지 않게 반을 넘기면 넣고, 몫이 있는 날에는 적어도 한 장을 준다.
  let base = 0;
  let acc = 0;
  for (const k of list) {
    const c = cost(k);
    if (budget <= 0 || acc + c / 2 > budget) break;
    acc += c;
    base += 1;
  }
  if (budget > 0 && base === 0 && list.length) base = 1;
  const bonus = state.daily[day]?.bonusNew || 0;
  const today = Math.min(base + bonus, cap, list.length);
  const left = Math.max(0, Math.min(today - scan.introduced, scan.unseen.length));
  const tooLate = day > sc.exam;
  const room = cap - Math.max(today, scan.introduced);
  const canAdd = tooLate ? 0 : Math.max(0, Math.min(room, scan.unseen.length - left));
  return { today, introduced: scan.introduced, left, cap, canAdd, tooLate, restDay: isRestDay(state, day), beforeStart: day < sc.start };
}

// 한 바퀴의 오늘 몫: 남은 카드를 남은 날에 고르게 나눈다(쉬는 날과 모의고사 날은 뺀다).
export function sweepLeft(core, scan) {
  const { state, day } = core;
  const sc = scheduleOf(state);
  if (day < sc.sweep || day > sc.sweepEnd) return 0;
  const off = (d) => isRestDay(state, d) || !!mockOn(sc, d);
  if (off(day)) return 0;
  let days = 0;
  for (let d = day; d <= sc.sweepEnd; d++) if (!off(d)) days += 1;
  const quota = Math.ceil((scan.sweep.length + scan.swept) / days);
  return Math.max(0, Math.min(quota - scan.swept, scan.sweep.length));
}

// 오늘 한 것. 복습 = 예정된 복습의 첫 시도, 새 카드 = 오늘 처음 본 카드, 다시 = 오늘 다시 내서 통과한 것, 한 바퀴 = 시험 전에 돌아본 것
export function doneToday(core, scan) {
  const { state, day } = core;
  let review = 0;
  let relearn = 0;
  for (const it of Object.values(state.items)) {
    if (it.lastAttemptDay !== day) continue;
    for (let i = it.attempts.length - 1; i >= 0 && it.attempts[i][1] === day; i--) {
      const a = it.attempts[i];
      if (a[3] === 'review') review += 1;
      else if (a[3] === 'reask' && a[4] & 4) relearn += 1;
    }
  }
  return { review, new: scan.introduced, relearn, sweep: scan.swept, total: review + scan.introduced + relearn + scan.swept };
}

// ── 세션 조립 ──

function take(keys, cost, limit) {
  const out = [];
  let ms = 0;
  for (const k of keys) {
    const c = cost(k);
    if (out.length && ms + c / 2 > limit) break;
    if (!out.length && limit <= 0) break;
    out.push(k);
    ms += c;
  }
  return { keys: out, ms };
}

// 고른 시간(분)만큼 담는다. 다시 → 복습(한 바퀴 포함)과 새 카드를 남은 양의 비율대로.
function pickToday(core, size, scan, quota, lap, pace) {
  const limit = size >= ALL_MINUTES ? Infinity : size * 60000;
  const carry = take(scan.carry, (k) => costOf(core, pace, k, 'reask'), limit);
  const old = [...scan.due, ...scan.sweep.slice(0, lap)];
  const fresh = scan.unseen.slice(0, quota.left);
  const cOld = (k) => costOf(core, pace, k, 'review');
  const cNew = (k) => costOf(core, pace, k, 'new');
  const room = limit - carry.ms;
  const need = sum(old, cOld) + sum(fresh, cNew);
  if (room >= need) return { carry: carry.keys, old, fresh, ms: carry.ms + need };
  const a = take(old, cOld, need ? (room * sum(old, cOld)) / need : 0);
  const b = take(fresh, cNew, room - a.ms);
  const c = take(old.slice(a.keys.length), cOld, room - a.ms - b.ms); // 새 카드가 모자라 남은 시간은 복습으로 채운다
  return { carry: carry.keys, old: [...a.keys, ...c.keys], fresh: b.keys, ms: carry.ms + a.ms + b.ms + c.ms };
}

export function shuffleArray(arr, random = Math.random) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function close(core, a, b) {
  const x = core.byKey.get(a);
  const y = core.byKey.get(b);
  return !!x && !!y && ((x.topic && x.topic === y.topic) || x.similar.includes(b));
}

// 주제가 같거나 헷갈리는 카드가 바로 이어지지 않게 놓는다(앞 카드의 답이 뒤 카드의 힌트가 되지 않게). 서술 · 실무도 연달아 오지 않게 한다.
// prior = 이 앞에 이미 놓은 카드
export function spread(core, keys, prior = []) {
  const left = keys.slice();
  const out = prior.slice(-3);
  const from = out.length;
  const bad = (k) => {
    let n = 0;
    for (let i = 1; i <= 3 && out.length - i >= 0; i++) if (close(core, k, out[out.length - i])) n += 4 - i;
    const prev = out.at(-1);
    if (prev && core.byKey.get(k).t !== 's' && core.byKey.get(prev).t !== 's') n += 1;
    return n;
  };
  while (left.length) {
    let best = 0;
    let score = Infinity;
    for (let i = 0; i < left.length && score > 0; i++) {
      const s = bad(left[i]);
      if (s < score) {
        score = s;
        best = i;
      }
    }
    out.push(left.splice(best, 1)[0]);
  }
  return out.slice(from);
}

export function assembleToday(core, size) {
  const scan = scanDay(core);
  const pace = paceOf(core.state);
  const p = pickToday(core, size, scan, quotaFor(core, scan, pace), sweepLeft(core, scan), pace);
  return [...p.carry, ...spread(core, shuffleArray([...p.old, ...p.fresh], core.random))];
}

function sizeOptions(core, scan, quota, lap, pace) {
  return SESSION_SIZES.map((size) => {
    const p = pickToday(core, size, scan, quota, lap, pace);
    return { size, count: p.carry.length + p.old.length + p.fresh.length, minutes: toMinutes(p.ms) };
  });
}

// ── 최종 점검 · 워밍업 · 약점 모드 ──

const attemptedToday = (it, day) => !!it && it.lastAttemptDay === day;

// 최종 점검(D-1): 한 바퀴에서 틀렸거나 자주 틀리는 카드, 아직 앞 단에 머문 카드. 40분까지.
export function finalList(core) {
  const { state } = core;
  const from = scheduleOf(state).sweep;
  const pace = paceOf(state);
  const list = core.qs
    .filter((q) => {
      const it = state.items[q.key];
      if (!it || it.seenCount === 0) return false;
      return it.relearnPending || it.box <= 1 || (it.notCleanDay != null && it.notCleanDay >= from) || (it.leech && it.box < MASTERED);
    })
    .map((q) => q.key)
    .sort((a, b) => (state.items[b].notCleanDay ?? 0) - (state.items[a].notCleanDay ?? 0) || state.items[b].lapses - state.items[a].lapses);
  return take(list, (k) => costOf(core, pace, k, 'review'), FINAL_MINUTES * 60000).keys;
}

// 그날 처음 만든 목록을 잡아 둔다(풀다가 목록이 줄어 '전체' 수가 흔들리지 않게).
export function finalListToday(core) {
  const { state, day } = core;
  if (day !== scheduleOf(state).final) return finalList(core);
  const entry = (state.daily[day] ||= { goalMet: false, bonusNew: 0 });
  if (!Array.isArray(entry.final)) entry.final = finalList(core);
  return entry.final.filter((k) => core.studyKeys.has(k));
}

export function warmupList(core) {
  const { state, day } = core;
  const from = scheduleOf(state).final;
  const pace = paceOf(state);
  // 그날 처음 만든 목록을 잡아 둔다(아침에 틀린 카드로 목록이 늘지 않게).
  const held = day === scheduleOf(state).exam ? state.daily[day]?.final : null;
  if (Array.isArray(held)) return held.filter((k) => core.studyKeys.has(k));
  const list = core.qs
    .filter((q) => {
      const it = state.items[q.key];
      return !!it && it.seenCount > 0 && q.t === 's' && (it.leech || (it.notCleanDay != null && it.notCleanDay >= from - 3));
    })
    .map((q) => q.key)
    .sort((a, b) => state.items[b].lapses - state.items[a].lapses);
  const out = take(list, (k) => costOf(core, pace, k, 'review'), WARMUP_MINUTES * 60000).keys;
  if (day === scheduleOf(state).exam) (state.daily[day] ||= { goalMet: false, bonusNew: 0 }).final = out.slice();
  return out;
}

export function remainingToday(core, keys) {
  return keys.filter((k) => !attemptedToday(core.state.items[k], core.day));
}

// 모드별 후보 목록(우선순위 순). today 모드는 assembleToday가 따로 맡는다.
// 약점 모드는 이미 본 카드만 낸다. 안 본 카드는 오늘 할 일과 더 풀기에서 나온다.
export function modeList(core, mode, opts = {}) {
  const { state, day } = core;
  const items = state.items;
  const seen = (q) => items[q.key] && items[q.key].seenCount > 0;
  const freshFirst = (a, b) => (attemptedToday(items[a], day) ? 1 : 0) - (attemptedToday(items[b], day) ? 1 : 0);
  const byLapses = (a, b) => items[b].lapses - items[a].lapses || items[a].box - items[b].box;
  const keysOf = (pred) => core.qs.filter(pred).map((q) => q.key);
  switch (mode) {
    case 'leech':
      return keysOf((q) => seen(q) && items[q.key].leech).sort((a, b) => freshFirst(a, b) || byLapses(a, b));
    case 'unit':
      return keysOf((q) => seen(q) && q.unit === opts.unit).sort((a, b) => freshFirst(a, b) || byLapses(a, b));
    case 'type':
      return keysOf((q) => seen(q) && q.t === opts.type).sort((a, b) => freshFirst(a, b) || byLapses(a, b));
    case 'todayWrong':
      return keysOf((q) => seen(q) && items[q.key].notCleanDay === day);
    case 'starred':
      return keysOf((q) => seen(q) && items[q.key].starred).sort(freshFirst);
    case 'final':
      return remainingToday(core, finalListToday(core));
    case 'warmup':
      return remainingToday(core, warmupList(core));
    case 'more': {
      // 더 풀기: 오늘 할 일을 마친 뒤 계속 풀 카드. 안 본 것(투입 순서) → 자주 틀린 것 → 낮은 단, 숙달은 맨 뒤.
      // 오늘 모두 풀었으면 전체에서 같은 순서로 다시 낸다.
      const rank = (k) => {
        const it = items[k];
        if (!it || it.seenCount === 0) return [0, core.order.get(k) ?? 0, 0];
        return [it.box >= MASTERED ? 2 : 1, -(it.leech ? 1000 : 0) - it.lapses, it.box];
      };
      const all = shuffleArray(core.qs.map((q) => q.key), core.random);
      const fresh = all.filter((k) => !attemptedToday(items[k], day));
      return (fresh.length ? fresh : all).sort((a, b) => {
        const x = rank(a);
        const y = rank(b);
        return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
      });
    }
    default:
      return null;
  }
}

const kindOf = (core, key) => (core.state.items[key]?.seenCount ? 'review' : 'new');

// 급한 순서를 지키면서 섞는다: 열두 장씩 끊고 그 안에서만 자리를 바꾸고 비슷한 카드를 떼어 놓는다. '끝까지'로 풀다 멈춰도 핵심 카드와 자주 틀린 카드를 먼저 보게 한다.
const MIX = 12;
function mixInOrder(core, keys) {
  const group = (k) => {
    const it = core.state.items[k];
    if (!it?.seenCount) return core.byKey.get(k).extra ? 1 : 0;
    return it.box >= MASTERED ? 3 : 2;
  };
  const out = [];
  for (let i = 0; i < keys.length; ) {
    let j = i + 1;
    while (j < keys.length && j - i < MIX && group(keys[j]) === group(keys[i])) j += 1;
    out.push(...spread(core, shuffleArray(keys.slice(i, j), core.random), out));
    i = j;
  }
  return out;
}

export function assembleMode(core, mode, size, opts) {
  const list = modeList(core, mode, opts);
  if (!list) return [];
  const scan = scanDay(core);
  // 그 모드에 낼 카드가 없으면 '오늘 다시'만으로 세션을 만들지 않는다. 최종 점검은 홈의 시작 버튼에 '다시'가 들어가므로 연다.
  const carryOnly = mode === 'final' && scan.carry.length > 0;
  if (list.length === 0 && !carryOnly) return [];
  const pace = paceOf(core.state);
  const limit = size >= ALL_MINUTES ? Infinity : size * 60000;
  const carry = take(scan.carry, (k) => costOf(core, pace, k, 'reask'), limit);
  const inCarry = new Set(scan.carry);
  const body = take(list.filter((k) => !inCarry.has(k)), (k) => costOf(core, pace, k, kindOf(core, k)), limit - carry.ms).keys;
  return [...carry.keys, ...mixInOrder(core, body)];
}

// 오늘 할 일의 현재 상태. 홈 · 세션 요약 · 달력 표시가 같은 숫자를 쓰게 한 군데서 계산한다.
//   main  오늘의 주 학습: 평소에는 'today', 시험 전날은 최종 점검('final'), 시험 날은 워밍업('warmup')
export function dayStatus(core) {
  const { state, day } = core;
  const pace = paceOf(state);
  const scan = scanDay(core);
  const quota = quotaFor(core, scan, pace);
  const lap = sweepLeft(core, scan);
  const due = { review: scan.due.length, new: quota.left, relearn: scan.carry.length, sweep: lap };
  due.total = due.review + due.new + due.relearn + due.sweep;
  const msToday =
    sum(scan.carry, (k) => costOf(core, pace, k, 'reask')) +
    sum([...scan.due, ...scan.sweep.slice(0, lap)], (k) => costOf(core, pace, k, 'review')) +
    sum(scan.unseen.slice(0, quota.left), (k) => costOf(core, pace, k, 'new'));
  due.estMinutes = toMinutes(msToday);
  const done = doneToday(core, scan);
  const sc = scheduleOf(state);

  let main;
  let sizes;
  if (day === sc.final) {
    const list = finalListToday(core);
    const fresh = remainingToday(core, list);
    const carryMs = sum(scan.carry, (k) => costOf(core, pace, k, 'reask'));
    const ms = (keys) => sum(keys, (k) => costOf(core, pace, k, 'review'));
    main = { mode: 'final', total: list.length, remaining: fresh.length + due.relearn, estMinutes: toMinutes(ms(fresh) + carryMs) };
    sizes = SESSION_SIZES.map((size) => {
      const limit = size >= ALL_MINUTES ? Infinity : size * 60000;
      const p = take(fresh, (k) => costOf(core, pace, k, 'review'), limit - carryMs);
      return { size, count: due.relearn + p.keys.length, minutes: toMinutes(carryMs + p.ms) };
    });
  } else if (day === sc.exam) {
    // 시험 날 아침은 짧은 워밍업만 권한다. 더 풀고 싶으면 [더 풀기]로 이어진다.
    const list = warmupList(core);
    const fresh = remainingToday(core, list);
    const ms = sum(fresh, (k) => costOf(core, pace, k, 'review'));
    main = { mode: 'warmup', total: list.length, remaining: fresh.length, estMinutes: toMinutes(ms) };
    sizes = SESSION_SIZES.map((size) => {
      const p = take(fresh, (k) => costOf(core, pace, k, 'review'), size >= ALL_MINUTES ? Infinity : size * 60000);
      return { size, count: p.keys.length, minutes: toMinutes(p.ms) };
    });
  } else {
    main = { mode: 'today', total: due.total + done.total, remaining: due.total, estMinutes: due.estMinutes };
    sizes = sizeOptions(core, scan, quota, lap, pace);
  }
  const studied = Object.values(state.items).some((it) => it.lastAttemptDay === day);
  return { scan, quota, due, done, main, sizes, goalMet: main.remaining === 0 && studied };
}
