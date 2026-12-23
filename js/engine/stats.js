// 진행 화면에 쓰는 숫자. 전부 저장된 시도 기록에서 그때그때 계산한다. 누적 정답률 · 예상 합격 확률은 일부러 만들지 않는다.

import { EXAM } from '../exam.js';
import { dayStr } from './days.js';
import { statusOf, inReview } from './rules.js';
import { scheduleOf, isRestDay, quotaFor, dayShare, scanDay, dayStatus, paceOf, dayTarget, toMinutes } from './plan.js';
import { resultView, PASS_PCT, TARGET_PCT } from './mock.js';
import { oneLine } from './questions.js';

const BIT_FIRST = 1;
const BIT_CLEAN = 4;
const WEAK_RECENT = 20;
const WEAK_MIN = 5;
const SCORE_RECENT = { s: 40, e: 15, c: 8 }; // 유형별 환산 점수에 쓰는 최근 시도 수
const SCORE_MIN = { s: 10, e: 4, c: 2 };

export function countByStatus(core) {
  const c = { new: 0, learning: 0, box1: 0, box2: 0, box3: 0, box4: 0, mastered: 0, leech: 0, total: core.qs.length };
  for (const q of core.qs) {
    const it = core.state.items[q.key];
    const s = statusOf(it);
    if (s === 'relearn') c.learning += 1;
    else c[s] += 1;
    if (it && it.leech) c.leech += 1;
  }
  return c;
}

// 날짜를 바꿔 다시 푼 첫 시도(예정된 복습 · 시험 전 한 바퀴). 외운 정도를 보여 주는 시도다.
const isRecall = (a) => a[3] === 'review' || (a[3] === 'practice' && !!(a[4] & BIT_FIRST));

// 약한 단원: 단원별 복습 첫 시도의 깨끗한 정답률(최근 20번, 5번 미만 제외) 낮은 순 3개
export function weakUnits(core) {
  const per = new Map();
  for (const q of core.qs) {
    const it = core.state.items[q.key];
    if (!it) continue;
    for (const a of it.attempts) if (isRecall(a)) (per.get(q.unit) || per.set(q.unit, []).get(q.unit)).push(a);
  }
  const out = [];
  for (const [unit, arr] of per) {
    const recent = arr.sort((x, y) => y[0] - x[0]).slice(0, WEAK_RECENT);
    if (recent.length < WEAK_MIN) continue;
    const clean = recent.filter((a) => a[4] & BIT_CLEAN).length;
    const rate = clean / recent.length;
    if (rate < 1) out.push({ unit, unitKo: core.unitKo(unit), n: recent.length, clean, rate });
  }
  return out.sort((a, b) => a.rate - b.rate || b.n - a.n).slice(0, 3);
}

// 유형별 환산 점수: 최근 복습 첫 시도에서 얻은 점수의 비율 × 그 유형의 배점
export function scoreByType(core) {
  const per = { s: [], e: [], c: [] };
  for (const q of core.qs) {
    const it = core.state.items[q.key];
    if (it) for (const a of it.attempts) if (isRecall(a) && a[5] != null) per[q.t].push([a[0], Number(a[5]) / q.points]);
  }
  const out = {};
  for (const t of ['s', 'e', 'c']) {
    const recent = per[t].sort((x, y) => y[0] - x[0]).slice(0, SCORE_RECENT[t]).map((x) => x[1]).filter(Number.isFinite);
    const max = EXAM.points[t] * EXAM.counts[t];
    const rate = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : null;
    out[t] = { n: recent.length, enough: recent.length >= SCORE_MIN[t], max, got: rate == null ? null : Math.round(rate * max * 2) / 2 };
  }
  return out;
}

function scanAttempts(core) {
  const perDay = new Map();
  const firstDays = new Map();
  for (const q of core.qs) {
    const it = core.state.items[q.key];
    if (!it) continue;
    if (it.firstDay != null) firstDays.set(it.firstDay, (firstDays.get(it.firstDay) || 0) + 1);
    for (const a of it.attempts) {
      const d = perDay.get(a[1]) || { attempts: 0, ms: 0, review: 0, reviewClean: 0 };
      d.attempts += 1;
      d.ms += Number.isFinite(a[8]) ? a[8] : Number.isFinite(a[6]) ? a[6] : 0;
      if (isRecall(a)) {
        d.review += 1;
        if (a[4] & BIT_CLEAN) d.reviewClean += 1;
      }
      perDay.set(a[1], d);
    }
  }
  return { perDay, firstDays };
}

export function buildProgress(core) {
  const { state, day } = core;
  const sc = scheduleOf(state);
  const scan = scanDay(core);
  const quota = quotaFor(core, scan, paceOf(state));
  const { perDay } = scanAttempts(core);
  const status = dayStatus(core);

  const acc = { days: 7, total: 0, clean: 0, rate: null };
  for (let d = day - 6; d <= day; d++) {
    const row = perDay.get(d);
    if (!row) continue;
    acc.total += row.review;
    acc.clean += row.reviewClean;
  }
  if (acc.total > 0) acc.rate = acc.clean / acc.total;

  // 달력은 첫 학습일 · 공부 시작일 · 오늘 가운데 가장 이른 날부터 시험일까지
  const start = state.startDay ?? day;
  const calendar = [];
  const from = Math.min(start, sc.start);
  const last = Math.min(Math.max(sc.exam, day), from + 130);
  for (let d = from; d <= last; d++) {
    calendar.push({
      day: dayStr(d), dDay: sc.exam - d, studied: perDay.has(d), goalMet: state.daily[d]?.goalMet === true,
      restDay: isRestDay(state, d), isToday: d === day, isExam: d === sc.exam, mock: sc.mocks.some((m) => m.day === d),
    });
  }

  // 최근 14일에 실제로 쓴 시간
  const minutes = [];
  for (let d = Math.max(from, day - 13); d <= day; d++) minutes.push({ day: dayStr(d), min: Math.round((perDay.get(d)?.ms || 0) / 60000) });

  // 마감까지 하루에 넣을 새 카드(오늘의 무게로)
  let shares = 0;
  let daysLeft = 0;
  const end = day <= sc.intakeEnd ? sc.intakeEnd : sc.sweepEnd;
  for (let d = Math.max(day, sc.start); d <= end; d++) {
    const s = dayShare(core, sc, d);
    shares += s;
    if (s) daysLeft += 1;
  }
  const share = dayShare(core, sc, Math.max(day, sc.start)) || 1;
  const avgPerDay = scan.coreLeft === 0 ? 0 : shares ? Math.ceil((scan.coreLeft * share) / shares) : null;

  const leeches = [];
  for (const q of core.qs) {
    const it = state.items[q.key];
    if (it && it.leech) leeches.push({ qid: q.id, no: q.no, t: q.t, stem: oneLine(q), lapses: it.lapses });
  }
  let afterSweep = 0;
  for (const q of core.qs) {
    const it = state.items[q.key];
    if (it && inReview(it) && it.dueDay != null && it.dueDay >= sc.sweep) afterSweep += 1;
  }

  return {
    day: dayStr(day),
    dDay: sc.exam - day,
    examDay: dayStr(sc.exam),
    counts: countByStatus(core),
    today: { due: status.due, done: status.done, estMinutes: status.due.estMinutes },
    intake: {
      remaining: scan.coreLeft, extra: scan.unseen.length - scan.coreLeft, perDay: quota.today, startDay: dayStr(sc.start), endDay: dayStr(sc.intakeEnd),
      restDay: quota.restDay, beforeStart: quota.beforeStart, late: day > sc.intakeEnd, daysLeft, avgPerDay,
    },
    reviewAccuracy: acc,
    score: scoreByType(core),
    weakUnits: weakUnits(core),
    leeches: leeches.sort((a, b) => b.lapses - a.lapses),
    mocks: state.mocks.map((m) => resultView(core, m, false)),
    passPct: PASS_PCT,
    targetPct: TARGET_PCT,
    minutes,
    targetMinutes: toMinutes(dayTarget(core, sc, day)),
    sweepDay: dayStr(sc.sweep),
    afterSweep,
    calendar,
  };
}
