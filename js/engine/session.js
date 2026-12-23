// 학습 세션: 예정 카드 대기열과 같은 세션 재출제 대기열.
// 세션 데이터(data)는 state.session에 그대로 들어가 답할 때마다 저장된다.

import { dayStr } from './days.js';
import { classify, applyAttempt, snapshot, restore, statusOf, STATUS_LABEL, MASTERED } from './rules.js';
import { judgeInput, scoreOf, cellOn, hintOf, slotsOf, ideasOf, norm } from './grade.js';
import { dayStatus } from './plan.js';
import { oneLine } from './questions.js';

const REASK_GAP = { s: 8, e: 3, c: 3 }; // 틀린 카드는 다른 카드가 이만큼 지나간 뒤에 다시 낸다(서술은 한 장이 길어 짧게)
const REASK_MAX = 3; // 한 세션에서 같은 카드를 다시 내는 횟수 상한
const CARD_MS_CAP = 15 * 60000; // 화면을 켜 둔 채 자리를 뜬 시간이 예상 시간에 섞이지 않게
const KEEP_SAMPLES = 50;
const GIVEN_MAX = 300; // 시도 기록에 남기는 내 답의 길이

export function newSessionData(core, { mode, size, unit, type, queue }) {
  const ts = core.ts();
  return {
    id: `s${ts.toString(36)}${Math.floor(core.random() * 46656).toString(36)}`,
    mode,
    unit: unit ?? null,
    type: type ?? null,
    size,
    day: core.day,
    startedAt: ts,
    endedAt: null,
    endedBy: null,
    queue, // 아직 안 낸 예정 카드
    planned: queue.length,
    doneMain: 0,
    shown: 0, // 지금까지 낸 카드 수(재출제 포함)
    reask: [], // { key, readyAt, lastShown } 틀린 순서대로
    reaskCounts: {},
    carried: [], // 이 세션에서 못 끝내 다음 세션 맨 앞으로 넘긴 카드
    cur: null,
    results: [],
  };
}

function pickNext(s) {
  // 1) 대기가 끝난 재출제 카드(가장 오래된 것부터) 2) 예정 카드 3) 남은 재출제 카드
  // 하루 분량이 짧아(열 장 안팎) 끝에 틀린 카드를 다음 세션으로 넘기면 '1장 남음'이 자주 생긴다. 남은 것은 간격을 못 채워도 마저 낸다.
  // 방금 본 답을 외워 쓴 것인지는 내일 복습에서 가려진다.
  let i = s.reask.findIndex((r) => r.readyAt <= s.shown);
  if (i < 0 && s.queue.length) return { key: s.queue.shift(), main: true };
  if (i < 0) i = s.reask.length ? 0 : -1;
  if (i < 0) return null;
  const [r] = s.reask.splice(i, 1);
  return { key: r.key, main: false };
}

// 세션 데이터만으로 만드는 요약(끝난 뒤에도 값이 변하지 않는 부분). 이 모양 그대로 저장되므로
// 카드 글은 넣지 않고 번호만 둔다. 화면에 줄 때 withRemaining이 메모리의 카드에서 글을 채운다.
export function summarizeStatic(core, data) {
  const of = (kind) => data.results.filter((r) => r.kind === kind);
  const review = of('review');
  const fresh = of('new');
  const practice = of('practice');
  const wrong = [];
  const seen = new Set();
  for (const r of data.results) {
    if (r.clean || seen.has(r.key)) continue;
    seen.add(r.key);
    if (core.byKey.has(r.key)) wrong.push({ qid: r.key, kind: r.kind });
  }
  return {
    mode: data.mode,
    startedAt: data.startedAt,
    endedAt: data.endedAt,
    ended: data.endedAt != null,
    endedBy: data.endedBy,
    reviewFirst: { correct: review.filter((r) => r.clean).length, total: review.length },
    newCount: fresh.length,
    newClean: fresh.filter((r) => r.clean).length,
    relearned: of('reask').filter((r) => r.clean).length,
    carried: new Set([...data.carried, ...data.reask.map((r) => r.key)]).size,
    practice: { correct: practice.filter((r) => r.correct).length, total: practice.length },
    wrong,
  };
}

export function withRemaining(core, summary) {
  const { due, main, goalMet } = dayStatus(core);
  const wrong = [];
  for (const w of summary.wrong || []) {
    const q = core.byKey.get(String(w.qid));
    if (q) wrong.push({ qid: q.id, no: q.no, t: q.t, stem: oneLine(q), kind: w.kind });
  }
  return { ...summary, wrong, remaining: { ...due }, main: { ...main }, goalMet };
}

// 세션을 닫는다. 다시 못 낸 카드는 '오늘 다시'로 남아 다음 세션 맨 앞에 나온다.
export function endSessionData(core, data, reason) {
  if (data.endedAt != null) return;
  for (const r of data.reask) if (!data.carried.includes(r.key)) data.carried.push(r.key);
  data.reask = [];
  data.cur = null;
  data.endedAt = core.ts();
  data.endedBy = reason;
  core.state.lastSummary = summarizeStatic(core, data);
  if (core.state.session === data) core.state.session = null;
}

// 기록에 남길 내 답 한 줄
const givenText = (j) => [...j.c.map((x) => x.g.trim()), j.t.trim()].filter(Boolean).join(' / ').slice(0, GIVEN_MAX);

// 채점한 카드를 화면에 줄 모양으로 만든다(풀이 · 모의고사 채점 · 문항 상세가 같이 쓴다). j가 없으면 답만 보여 준다.
export function answerSheet(core, q, j) {
  const used = new Set((j ? j.c : []).map((x) => x.m).filter((m) => m != null));
  const slots = j && q.cellsAny
    ? j.c.map((x, k) => ({ x, k, cell: x.m == null ? null : q.cells[x.m] }))
    : q.cells.map((cell, k) => ({ x: j ? j.c[k] : null, k, cell }));
  return {
    cells: slots.map(({ x, k, cell }) => ({
      k,
      label: q.cellsAny ? '' : cell.label,
      answer: cell ? cell.answer : '',
      also: cell ? cell.also.slice(0, 4) : [],
      given: x ? x.g : '',
      state: x ? x.s : null,
      over: x ? x.o : null,
      on: x ? cellOn(x) : null,
      confused: x ? x.w || null : null,
    })),
    cellsAny: q.cellsAny,
    // 순서 없이 쓰는 문항에서 내가 안 쓴 나머지 답
    others: j && q.cellsAny ? q.cells.filter((_, k) => !used.has(k)).map((c) => c.answer) : [],
    ideas: q.ideas.map((x, k) => ({
      k, part: x.part, name: x.name, desc: x.desc, must: x.must,
      n: j ? !!j.i[k].n : null,
      d: j ? !!j.i[k].d : null,
    })),
    ideasAny: q.ideasAny,
    text: j ? j.t : '',
    bad: j ? !!j.bad : false,
    model: q.model,
    why: q.why,
    tip: q.tip,
    note: q.note,
  };
}

// 판정표 하나를 고친다. patch: { cell, over } · { idea, name } · { idea, desc } · { bad }
export function patchJudge(j, patch) {
  if (Number.isInteger(patch.cell) && j.c[patch.cell]) j.c[patch.cell].o = patch.over ?? null;
  if (Number.isInteger(patch.idea) && j.i[patch.idea]) {
    const x = j.i[patch.idea];
    if (typeof patch.name === 'boolean') {
      x.n = patch.name ? 1 : 0;
      if (!patch.name) x.d = 0;
    }
    if (typeof patch.desc === 'boolean') {
      x.d = patch.desc ? 1 : 0;
      if (patch.desc) x.n = 1; // 설명을 썼으면 핵심어도 쓴 것이다
    }
  }
  if (typeof patch.bad === 'boolean') j.bad = patch.bad ? 1 : 0;
}

export function openSession(core, data) {
  const live = () => core.state.session === data && data.endedAt == null;

  function closeCard(cur) {
    // 카드 한 장에 쓴 시간(해설 읽기 포함)을 모아 예상 시간 계산에 쓴다.
    const a = cur.answered;
    const totalMs = Math.min(Math.max(0, core.ts() - cur.at), CARD_MS_CAP);
    const item = core.state.items[cur.key];
    const last = item && item.attempts.at(-1);
    if (last && last[0] === a.at) last[8] = totalMs;
    const t = core.state.timing;
    const push = (name, v) => {
      const arr = (t[`${item.t}.${name}`] ||= []);
      arr.push(v);
      if (arr.length > KEEP_SAMPLES) arr.splice(0, arr.length - KEEP_SAMPLES);
    };
    if (cur.kind === 'new') {
      push('new', totalMs);
      push('missNew', a.clean ? 0 : 1);
    } else if (cur.kind === 'review') {
      push('review', totalMs);
      push('missReview', a.clean ? 0 : 1);
    } else if (cur.kind === 'reask') push('reask', totalMs);
  }

  function advance() {
    for (;;) {
      const pick = pickNext(data);
      if (!pick) {
        endSessionData(core, data, 'done');
        return null;
      }
      const q = core.byKey.get(pick.key);
      // 저장해 둔 세션을 이어 가는데 그사이 데이터에서 빠진 카드면 건너뛴다.
      if (!q || !core.studyKeys.has(pick.key)) {
        if (pick.main) data.planned -= 1;
        continue;
      }
      const item = core.item(pick.key);
      const kind = classify(item, data.day);
      if (!pick.main && kind !== 'reask') continue;
      data.shown += 1;
      if (!pick.main) data.reaskCounts[pick.key] = (data.reaskCounts[pick.key] || 0) + 1;
      data.cur = {
        key: pick.key,
        kind,
        main: pick.main,
        status: statusOf(item),
        hinted: false,
        at: core.ts(),
        answered: null,
        resultAt: null,
        queued: false,
      };
      return data.cur;
    }
  }

  // 채점 뒤 세션 쪽 장부를 맞춘다. 채점을 고쳐 다시 반영할 때도 부른다.
  function settle(cur, item) {
    const a = cur.answered;
    const entry = { key: cur.key, kind: cur.kind, main: cur.main, correct: a.correct, clean: a.clean, half: a.half };
    if (cur.resultAt == null) {
      cur.resultAt = data.results.length;
      data.results.push(entry);
      if (cur.main) data.doneMain += 1;
    } else data.results[cur.resultAt] = entry;

    if (item.relearnPending && !cur.queued) {
      cur.queued = true;
      if ((data.reaskCounts[cur.key] || 0) >= REASK_MAX) data.carried.push(cur.key);
      else data.reask.push({ key: cur.key, readyAt: data.shown + REASK_GAP[item.t], lastShown: data.shown });
    } else if (!item.relearnPending && cur.queued) {
      // 틀림을 맞음으로 고쳤다: 줄 세워 둔 재출제를 뺀다.
      cur.queued = false;
      data.reask = data.reask.filter((r) => r.key !== cur.key);
      data.carried = data.carried.filter((k) => k !== cur.key);
    }
  }

  function progress() {
    const mainLeft = data.queue.length > 0 || (data.cur != null && data.cur.main);
    return {
      done: data.doneMain,
      total: data.planned,
      shown: data.shown,
      reaskLeft: data.reask.length,
      phase: mainLeft || data.endedAt != null ? 'main' : 'reask',
      // 예정 카드를 푼 순서대로: ok 깨끗이 맞힘 · mid 절반 넘게 맞혔거나 깨끗하지 않음 · no 틀림
      cells: data.results.filter((r) => r.main).map((r) => (r.clean ? 'ok' : r.correct || r.half ? 'mid' : 'no')),
    };
  }

  function cardView() {
    const cur = data.cur;
    if (!live() || !cur) return null;
    const q = core.byKey.get(cur.key);
    const item = core.item(cur.key);
    return {
      ...core.face(q),
      kind: cur.kind,
      main: cur.main, // 예정 카드(진행 칸 하나를 차지)인지. false = 이 세션에서 틀려 다시 나온 카드
      status: cur.status,
      statusLabel: STATUS_LABEL[cur.status],
      leech: item.leech,
      starred: item.starred,
      hinted: cur.hinted,
      hint: cur.hinted ? hintView(q) : null,
      answered: cur.answered != null,
      progress: progress(),
    };
  }

  const hintView = (q) => ({
    cells: q.cellsAny ? q.cells.map((c) => hintOf(c.answer)) : q.cells.map((c) => `${c.label ? `${c.label} ` : ''}${hintOf(c.answer)}`),
    ideas: q.ideas.map((x) => hintOf(x.name)),
  });

  function buildFeedback() {
    const cur = data.cur;
    if (!cur || !cur.answered) return null;
    const a = cur.answered;
    const q = core.byKey.get(cur.key);
    const item = core.item(cur.key);
    const status = statusOf(item);
    return {
      ...core.face(q),
      ...answerSheet(core, q, a.judge),
      kind: cur.kind,
      main: cur.main,
      correct: a.correct,
      clean: a.clean,
      got: a.got,
      max: a.max,
      half: a.half,
      typo: a.typo,
      hinted: cur.hinted,
      firstExposure: a.firstExposure,
      latencyMs: a.latencyMs,
      starred: item.starred,
      doubt: item.doubt,
      similar: core.similarOf(q),
      willReask: item.relearnPending,
      after: {
        status,
        statusLabel: STATUS_LABEL[status],
        box: item.box,
        dueDay: dayStr(item.dueDay),
        dueInDays: item.dueDay == null ? null : item.dueDay - (cur.day ?? data.day),
        leech: item.leech,
        becameLeech: a.becameLeech,
        mastered: item.box >= MASTERED && status === 'mastered',
      },
    };
  }

  // 판정표를 점수로 바꿔 카드 진도에 반영한다.
  function grade(cur) {
    const a = cur.answered;
    const q = core.byKey.get(cur.key);
    const item = core.item(cur.key);
    const s = scoreOf(q, a.judge);
    const res = applyAttempt(item, {
      kind: cur.kind,
      mode: data.mode,
      correct: s.pass,
      peeked: cur.hinted,
      guessed: s.pass && s.typo,
      selectedId: String(s.got),
      latencyMs: a.latencyMs,
      order: givenText(a.judge),
      edits: a.edits,
      ts: a.at,
      today: cur.day ?? data.day,
    });
    Object.assign(a, {
      correct: s.pass, got: s.got, max: s.max, half: s.ratio >= 0.5, typo: s.typo,
      clean: res.clean, firstExposure: res.firstExposure, becameLeech: res.becameLeech,
    });
    settle(cur, item);
    core.afterAttempt();
    core.save();
  }

  const api = {
    info: () => ({ id: data.id, mode: data.mode, unit: data.unit, type: data.type, size: data.size, startedAt: data.startedAt, planned: data.planned }),
    current: cardView,
    progress,

    // 첫소리 힌트. 보면 깨끗한 정답이 되지 않는다.
    hint() {
      const cur = data.cur;
      if (!live() || !cur) return null;
      if (!cur.answered && !cur.hinted) {
        cur.hinted = true;
        core.save();
      }
      return hintView(core.byKey.get(cur.key));
    },

    // input: { c: ['칸 1', …], i: '핵심어 글' }. 모두 비워 두면 '적지 않고 답 보기'다.
    answer(input, opts) {
      const cur = data.cur;
      if (!live() || !cur) return null;
      if (cur.answered) return buildFeedback(); // 두 번 탭
      const q = core.byKey.get(cur.key);
      // 답을 받기 전에 날짜부터 맞춘다. 전날 띄워 둔 카드에 온 답은 새 날의 시도다. 세션은 이 카드까지만 받고 next()에서 닫힌다.
      core.tick(data);
      if (core.day !== data.day) {
        const item = core.item(cur.key);
        cur.kind = classify(item, core.day);
        cur.status = statusOf(item);
      }
      cur.day = core.day;
      const ts = core.ts();
      const given = opts && Number.isFinite(opts.latencyMs) && opts.latencyMs >= 0 ? opts.latencyMs : ts - cur.at;
      cur.answered = {
        judge: judgeInput(q, input, core.state.alias[cur.key]),
        edits: 0,
        latencyMs: Math.round(given),
        before: snapshot(core.item(cur.key)),
        at: ts,
      };
      grade(cur);
      return buildFeedback();
    },

    feedback: () => (live() ? buildFeedback() : null),

    // 채점을 고친다(같은 뜻 · 오타 · 떠올렸다 · 핵심어와 설명 체크). 다음 카드로 넘어가기 전까지만 된다.
    adjust(patch) {
      const cur = data.cur;
      if (!live() || !cur || !cur.answered) return null;
      const a = cur.answered;
      const q = core.byKey.get(cur.key);
      patchJudge(a.judge, patch);
      if (Number.isInteger(patch.cell)) registerAlias(q, a.judge, patch.cell);
      a.edits += 1;
      // 이미 반영한 시도를 되돌리고 고친 판정으로 다시 넣는다.
      const item = core.item(cur.key);
      item.attempts.pop();
      restore(item, a.before);
      grade(cur);
      return buildFeedback();
    },

    next() {
      if (!live()) return null;
      const cur = data.cur;
      if (cur && !cur.answered) return cardView();
      if (cur) closeCard(cur);
      data.cur = null;
      // 학습일은 카드 사이에서만 넘긴다. 날짜가 바뀌었으면 tick이 이 세션을 닫는다.
      core.tick();
      if (!live()) {
        core.save();
        return null;
      }
      const card = advance();
      core.save();
      return card ? cardView() : null;
    },

    summary: () => withRemaining(core, summarizeStatic(core, data)),
  };

  // '같은 뜻이에요'로 고친 글은 이 카드의 허용 답에 넣어 다음부터 맞게 채점한다. 판정을 되돌리면 뺀다.
  function registerAlias(q, j, k) {
    const x = j.c[k];
    const word = x && x.g.trim();
    if (!word) return;
    const slot = q.cellsAny ? 'cx' : `c${k}`;
    const all = core.state.alias;
    const list = (all[q.key]?.[slot] || []).filter((w) => norm(w) !== norm(word));
    if (x.o === 'same') list.push(word);
    if (list.length) (all[q.key] ||= {})[slot] = list;
    else if (all[q.key]) {
      delete all[q.key][slot];
      if (!Object.keys(all[q.key]).length) delete all[q.key];
    }
  }

  // 이어 가려는 세션의 지금 카드가 그사이 데이터에서 빠졌으면 다음 카드로 넘어간다.
  if (live() && data.cur && !core.studyKeys.has(data.cur.key)) {
    if (data.cur.main && !data.cur.answered) data.planned -= 1;
    data.cur = null;
  }
  if (live() && !data.cur) {
    advance();
    core.save();
  }
  return api;
}

export { slotsOf, ideasOf };
