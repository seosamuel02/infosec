// 카드 상태 기계. 한 번의 시도가 카드 진도를 어떻게 바꾸는지만 다룬다. 날짜는 전부 학습일 번호(정수)다.
// 간격과 단은 11번 문서(공부법) 2.1 · 2.2에서 정했다. 석 달짜리 공부라 CCSA · CCSE의 +1 · +2 · +4일보다 길다.

// 단 → 더할 학습일 수. t: 's' 단답 · 'e' 서술 · 'c' 실무
export const LADDERS = { s: [1, 3, 7, 21], e: [1, 3, 7, 21], c: [3, 14] };
export const MASTERED = 5; // 숙달을 나타내는 단. 정기 출제가 없고 시험 전 '한 바퀴'에서 다시 본다
export const LEECH_AT = 3;
// 처음 보는 카드를 깨끗하게 맞히면 이미 아는 것으로 보고 앞 단을 건너뛴다. 실무는 지문이 길어 건너뛰지 않는다.
const KNOWN_BOX = { s: 3, e: 3, c: 1 };

const BIT = { first: 1, correct: 2, clean: 4, peeked: 8, guessed: 16 };

export const STATUS_LABEL = {
  new: '새 카드',
  relearn: '오늘 다시',
  box1: '복습 1단',
  box2: '복습 2단',
  box3: '복습 3단',
  box4: '복습 4단',
  mastered: '숙달',
};

export const stepsOf = (item) => LADDERS[item.t] || LADDERS.s;
export const inReview = (item) => item.box >= 1 && item.box < MASTERED;

export function newItem(rev, t) {
  return {
    t: LADDERS[t] ? t : 's',
    box: 0, // 0 = 아직 안 봄, 1~4 = 복습 단, 5 = 숙달
    dueDay: null,
    relearnPending: false,
    relearnAt: null, // '오늘 다시'가 된 시각. 다음 세션 맨 앞에 낼 순서를 정한다
    lastAttemptDay: null,
    firstDay: null,
    lapseDay: null,
    notCleanDay: null, // 마지막으로 깨끗하지 않았던 날(오늘 틀린 카드 · 최종 점검 · 워밍업 목록)
    lapses: 0,
    leech: false,
    seenCount: 0,
    wrongCount: 0,
    peekCount: 0, // 힌트를 본 횟수
    guessCount: 0, // 오타로 처리한 횟수
    starred: false,
    doubt: false,
    rev: rev ?? 1,
    attempts: [],
  };
}

export function statusOf(item) {
  if (!item) return 'new';
  if (item.relearnPending) return 'relearn';
  if (item.box <= 0) return 'new';
  if (item.box >= MASTERED) return 'mastered';
  return `box${item.box}`;
}

// 이 카드를 지금 내면 어떤 시도인가.
//   new      처음 보는 카드
//   review   예정된 복습의 그날 첫 시도
//   reask    오늘 깨끗하지 않아 다시 내는 것
//   practice 예정에 없는 연습 · 시험 전 한 바퀴(맞혀도 단을 올리지 않는다)
export function classify(item, today) {
  if (item.relearnPending) return 'reask';
  if (item.box === 0) return 'new';
  if (inReview(item) && item.dueDay != null && item.dueDay <= today && item.lastAttemptDay !== today) return 'review';
  return 'practice';
}

// lapses는 '첫 노출 뒤로 깨끗하지 않았던 학습일 수'라서 하루에 한 번만, 첫 노출 날은 빼고 센다.
function addLapse(item, today) {
  if (item.firstDay === today || item.lapseDay === today) return;
  item.lapses += 1;
  item.lapseDay = today;
  if (item.lapses >= LEECH_AT) item.leech = true; // 표시만 한다. 매일 내면 복습 횟수가 두 배가 된다(11번 문서 2.1)
}

// 깨끗하지 않았던 카드. 단답 · 서술은 오늘 다시 내고, 실무는 한 장에 몇 분씩 걸려 다음 날로 미룬다.
function failed(item, a) {
  if (item.t === 'c') {
    item.relearnPending = false;
    item.relearnAt = null;
    item.box = 1;
    item.dueDay = a.today + 1;
    return;
  }
  if (!item.relearnPending) item.relearnAt = a.ts;
  item.relearnPending = true;
}

function toBox(item, box, today) {
  const steps = stepsOf(item);
  item.relearnPending = false;
  item.relearnAt = null;
  if (box > steps.length) {
    item.box = MASTERED;
    item.dueDay = null;
  } else {
    item.box = box;
    item.dueDay = today + steps[box - 1];
  }
}

function record(item, a) {
  const firstOfDay = item.lastAttemptDay !== a.today;
  item.seenCount += 1;
  if (!a.correct) item.wrongCount += 1;
  if (a.peeked) item.peekCount += 1;
  if (a.guessed) item.guessCount += 1;
  item.lastAttemptDay = a.today;
  if (!a.clean) item.notCleanDay = a.today;
  const bits =
    (firstOfDay ? BIT.first : 0) |
    (a.correct ? BIT.correct : 0) |
    (a.clean ? BIT.clean : 0) |
    (a.peeked ? BIT.peeked : 0) |
    (a.guessed ? BIT.guessed : 0);
  const ms = Number.isFinite(a.latencyMs) ? Math.max(0, Math.round(a.latencyMs)) : null;
  // [시각, 학습일, 모드, 종류, 비트, 얻은 점수, 응답 ms, 내가 쓴 답, 해설까지 본 ms, 처음 찍힌 시각(날짜를 바로잡은 것만), 채점을 고친 횟수]
  item.attempts.push([a.ts, a.today, a.mode, a.kind, bits, a.selectedId ?? null, ms, a.order ?? '', null, null, a.edits | 0]);
  return firstOfDay;
}

// 학습 세션의 시도 하나를 반영한다. kind는 classify()가 낸 값.
//   correct 통과(단답은 모든 칸, 서술 · 실무는 필수 핵심어와 80%) · peeked 힌트를 봄 · guessed 오타로 처리함
export function applyAttempt(item, a) {
  const firstExposure = item.seenCount === 0;
  const wasLeech = item.leech;
  const clean = a.correct && !a.peeked && !a.guessed;
  if (firstExposure) item.firstDay = a.today;

  if (a.correct && a.guessed && !a.peeked) {
    // 오타: 아는 것으로 보되 단은 올리지 않고 내일 다시 본다. 틀린 날로 세지 않는다.
    if (a.kind !== 'practice') {
      const box = a.kind === 'review' ? Math.max(1, item.box) : 1;
      toBox(item, box, a.today);
      item.dueDay = a.today + 1;
    }
  } else if (a.kind === 'new') {
    if (clean) toBox(item, KNOWN_BOX[item.t] || 1, a.today);
    else failed(item, a);
  } else if (a.kind === 'review') {
    if (clean) toBox(item, item.box + 1, a.today);
    else {
      addLapse(item, a.today);
      failed(item, a);
    }
  } else if (a.kind === 'reask') {
    if (clean) toBox(item, 1, a.today);
  } else if (!a.correct) {
    addLapse(item, a.today);
    failed(item, a);
  }

  const firstOfDay = record(item, { ...a, clean });
  return { clean, firstOfDay, firstExposure, becameLeech: !wasLeech && item.leech };
}

// 모의고사 채점. 종이에 쓴 답을 스스로 채점한 결과라 맞힌 카드는 오늘 처음 본 것만 한 단 올린다.
export function applyMockAttempt(item, a) {
  const firstExposure = item.seenCount === 0;
  const attemptedToday = item.lastAttemptDay === a.today;
  const wasLeech = item.leech;
  if (firstExposure) item.firstDay = a.today;
  if (a.correct) {
    if (!a.marked && !attemptedToday && !item.relearnPending) toBox(item, item.box >= MASTERED ? MASTERED + 1 : item.box + 1, a.today);
  } else {
    addLapse(item, a.today);
    toBox(item, 1, a.today);
    item.dueDay = a.today + 1;
  }
  const clean = a.correct && !a.marked;
  record(item, { ...a, kind: 'mock', clean, peeked: false, guessed: false });
  return { clean, firstExposure, becameLeech: !wasLeech && item.leech };
}

// 학습일이 바뀌면 못 끝낸 '오늘 다시' 카드는 1단으로 두고 새 날의 복습 대상으로 만든다.
export function rolloverItem(item, newDay) {
  if (!item.relearnPending) return false;
  item.relearnPending = false;
  item.relearnAt = null;
  item.box = 1;
  item.dueDay = newDay;
  return true;
}

// 채점을 고치면(같은 뜻 · 오타 · 핵심어 체크) 이미 반영한 시도를 되돌리고 다시 넣는다. 답하기 직전 값을 떠 둔다.
const SCALARS = [
  'box', 'dueDay', 'relearnPending', 'relearnAt', 'lastAttemptDay', 'firstDay', 'lapseDay',
  'notCleanDay', 'lapses', 'leech', 'seenCount', 'wrongCount', 'peekCount', 'guessCount',
];

export function snapshot(item) {
  const s = {};
  for (const k of SCALARS) s[k] = item[k];
  return s;
}

export function restore(item, snap) {
  for (const k of SCALARS) if (k in snap) item[k] = snap[k];
}

export function readAttempt(a) {
  const bits = a[4] | 0;
  return {
    at: a[0],
    day: a[1],
    mode: a[2],
    kind: a[3],
    firstOfDay: !!(bits & BIT.first),
    correct: !!(bits & BIT.correct),
    clean: !!(bits & BIT.clean),
    peeked: !!(bits & BIT.peeked),
    guessed: !!(bits & BIT.guessed),
    got: a[5] == null || a[5] === '' ? null : Number(a[5]),
    latencyMs: a[6],
    given: a[7],
    totalMs: a[8] ?? null,
  };
}

export function isValidAttempt(a) {
  return (
    Array.isArray(a) && a.length >= 8 && Number.isFinite(a[0]) && Number.isInteger(a[1]) &&
    typeof a[2] === 'string' && typeof a[3] === 'string' && Number.isInteger(a[4])
  );
}
