// 문제 풀이: 답을 치고 [채점하기] → 채점표에서 고칠 것을 고치고 → [다음 카드]. 규칙은 엔진이 정하고 여기서는 보여 주고 누름만 받는다.
import { $, $$, html, icon, inDays } from './dom.js';
import { ctx, nav } from './ctx.js';
import { anim, reduced, slideAnim, haptic } from './motion.js';
import { bodyHTML, inputHTML, sheetHTML, expHTML, patchOf, wireBody } from './qview.js';
import { openSheet, toast } from './sheet.js';
import { storageKey } from '../exam.js';

const NEXT_LOCK = 700; // 채점 뒤 이만큼은 '다음 카드'가 눌리지 않는다(두 번 눌러 해설을 건너뛰는 일 방지)
const VIEW_KEY = storageKey('view');
const DRAFT_KEY = storageKey('draft'); // 치던 답. 앱을 내렸다 돌아와도 남게 이 탭에만 둔다

const S = { session: null, card: null, fb: null, gradedAt: 0, shownAt: 0, awayMs: 0, awayAt: 0, lockTimer: 0, checkTop: 0 };

const scroller = () => $('#q-stage > .q-scroll:not([data-old])');
const session = {
  set(k, v) {
    try {
      if (v == null) sessionStorage.removeItem(k);
      else sessionStorage.setItem(k, v);
    } catch {
      // 못 적어도 홈의 '이어서 풀기'로 돌아올 수 있다.
    }
  },
  get(k) {
    try {
      return sessionStorage.getItem(k);
    } catch {
      return null;
    }
  },
};

function chipsOf(card) {
  const cls = card.status === 'relearn' ? 'warn' : card.status === 'mastered' ? 'ok' : '';
  const out = [{ text: card.kind === 'practice' ? `${card.statusLabel} · 연습` : card.statusLabel, cls }];
  if (card.leech) out.push({ text: '자주 틀림', cls: 'no' });
  return out;
}

function drawHead() {
  const p = S.session.progress();
  const answered = !!S.fb;
  const at = answered ? p.done : p.done + 1;
  $('#q-count').innerHTML = S.card.main
    ? html`<b>${Math.max(1, Math.min(at, p.total))}</b> / ${p.total}`
    : html`<b>다시 풀기</b> · ${p.done} / ${p.total}`;
  const el = $('#q-progress');
  el.className = `q-progress${p.total > 60 ? ' many' : ''}`;
  let cells = '';
  for (let i = 0; i < p.total; i++) cells += `<i class="${i < p.done ? p.cells[i] || 'done' : i === p.done && S.card.main && !answered ? 'now' : ''}"></i>`;
  el.innerHTML = cells;
}

// ── 답 칸 ──
const inputs = () => $$('.cell-in', scroller());
const ideaBox = () => $('[data-ideas]', scroller());
const readInput = () => ({ c: inputs().map((x) => x.value), i: ideaBox() ? ideaBox().value : '' });
const typedAny = () => {
  const v = readInput();
  return v.c.some((x) => x.trim()) || !!v.i.trim();
};

function saveDraft() {
  if (S.card && !S.fb) session.set(DRAFT_KEY, JSON.stringify({ id: S.session.info().id, key: S.card.qid, shown: S.card.progress.shown, ...readInput() }));
}

function loadDraft() {
  try {
    const d = JSON.parse(session.get(DRAFT_KEY) || 'null');
    if (!d || d.id !== S.session.info().id || d.key !== S.card.qid || d.shown !== S.card.progress.shown) return;
    inputs().forEach((x, k) => {
      if (typeof d.c?.[k] === 'string') x.value = d.c[k];
    });
    if (ideaBox() && typeof d.i === 'string') ideaBox().value = d.i;
  } catch {
    // 치던 답이 없으면 빈 칸으로 시작한다.
  }
}

// ── 아래 조작부 ──
function drawHint() {
  const el = $('#q-peek');
  const h = S.card.hint;
  el.classList.toggle('used', !!h);
  el.innerHTML = h
    ? html`<span class="hint-text"><b>힌트</b>${[...h.cells, ...h.ideas].join(' / ')}</span>`
    : html`<button class="peek-btn" type="button" id="q-hint-btn"><span class="ko-glyph" aria-hidden="true">ㄱ</span>첫소리 힌트</button>
        <span class="peek-note">${S.card.kind === 'practice' ? '연습이라 봐도 일정이 바뀌지 않아요' : '보면 오늘 다시 나와요'}</span>`;
}

function drawCta() {
  clearTimeout(S.lockTimer);
  if (!S.card) return;
  const cta = $('#q-cta');
  let label;
  let on = true;
  let wait = false;
  if (!S.fb) label = typedAny() ? '채점하기' : '적지 않고 답 보기';
  else {
    const p = S.session.progress();
    label = p.done >= p.total && p.reaskLeft === 0 ? '끝내기' : '다음 카드';
    const left = NEXT_LOCK - (performance.now() - S.gradedAt);
    if (left > 0) {
      on = false;
      wait = true;
      S.lockTimer = setTimeout(drawCta, left + 20);
    }
  }
  cta.textContent = label;
  cta.classList.toggle('alt', !S.fb && !typedAny());
  cta.setAttribute('aria-disabled', String(!on));
  cta.classList.toggle('is-wait', wait);
  if (on) haptic(cta);
}

const num = (n) => String(n).replace(/\.0$/, '');

function subText(fb) {
  const a = fb.after;
  if (!fb.correct) {
    const out = [];
    if (fb.willReask) out.push('오늘 다시 나와요');
    else if (fb.kind !== 'practice' || fb.t === 'c') out.push(`${inDays(a.dueInDays ?? 1)} 다시 나와요`);
    if (a.becameLeech) out.push('자주 틀리는 카드가 됐어요');
    return out.join(' · ');
  }
  if (fb.kind === 'practice') return '연습이라 복습 일정은 그대로예요';
  if (fb.hinted) return fb.willReask ? '힌트를 봐서 오늘 다시 나와요' : `힌트를 봐서 ${inDays(a.dueInDays ?? 1)} 다시 나와요`;
  if (fb.typo) return '오타로 처리해서 내일 다시 나와요';
  if (a.mastered) return '숙달했어요. 시험 전 한 바퀴에서 다시 봐요';
  return a.dueInDays == null ? '' : `다음 복습은 ${inDays(a.dueInDays)}`;
}

function drawVerdict() {
  const fb = S.fb;
  const el = $('#q-verdict');
  const cls = fb.correct ? (fb.clean || fb.kind === 'practice' ? 'ok' : 'mid') : fb.half ? 'mid' : 'no';
  el.className = `q-verdict ${cls}`;
  const main = fb.correct ? '맞았어요' : fb.half ? '조금 모자라요' : '틀렸어요';
  const sub = subText(fb);
  el.innerHTML = html`<div class="v-text"><span class="v-main">${icon(fb.correct ? 'check' : 'x')}${main}<span class="v-pts num">${num(fb.got)} / ${fb.max}점</span></span>${sub ? html`<span class="v-sub">${sub}</span>` : ''}</div>`;
}

// ── 채점 화면 ──
function drawSheet() {
  const sc = scroller();
  $('.q-sheet', sc).innerHTML = html`${sheetHTML(S.fb)}`;
  drawVerdict();
  drawHead();
  drawCta();
}

function reveal(animate) {
  const sc = scroller();
  const body = $('.q-body', sc);
  const doubt = S.fb.doubt;
  body.classList.add('is-judged');
  $('.q-in', body)?.remove();
  $('.q-exp', body).innerHTML = html`${expHTML(S.fb, S.fb, { doubt })}`;
  $('#q-bar').classList.add('is-judged');
  drawSheet();
  const sheet = $('.q-sheet', body);
  // 문제가 길면 채점표가 보이게 내린다. 짧으면 문제와 함께 보인다.
  const over = sheet.offsetTop + Math.min(sheet.offsetHeight, sc.clientHeight - 40) - (sc.scrollTop + sc.clientHeight);
  sc.scrollTop = over > 0 ? Math.min(sheet.offsetTop - 12, sc.scrollTop + over) : sc.scrollTop;
  if (animate && !reduced()) {
    anim(sheet, [{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,0,0,1)' });
    anim($('.q-exp', body), [{ opacity: 0 }, { opacity: 1 }], { duration: 300, delay: 120, easing: 'ease-out', fill: 'backwards' });
  }
}

function grade() {
  const now = performance.now();
  const away = S.awayMs + (S.awayAt ? now - S.awayAt : 0);
  const input = readInput();
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // 자판을 내린다
  let fb;
  try {
    fb = S.session.answer(input, { latencyMs: Math.max(0, Math.round(now - S.shownAt - away)) });
  } catch {
    toast('채점하지 못했어요. 다시 눌러 주세요.');
    return;
  }
  if (!fb) {
    finish(); // 세션이 닫혔다(날짜가 바뀐 경우)
    return;
  }
  session.set(DRAFT_KEY, null);
  S.fb = fb;
  S.gradedAt = now;
  reveal(true);
}

function mount(card, animate) {
  const stage = $('#q-stage');
  const olds = $$('.q-scroll', stage);
  for (const o of olds) {
    o.dataset.old = '1';
    o.style.pointerEvents = 'none';
    o.setAttribute('aria-hidden', 'true');
    for (const x of $$('input,textarea', o)) x.disabled = true;
  }
  const sc = document.createElement('div');
  sc.className = 'scroll q-scroll';
  sc.innerHTML = html`<div class="q-body">${bodyHTML(card, { chips: chipsOf(card) })}${card.answered ? '' : inputHTML(card)}<div class="q-sheet" lang="ko"></div><section class="q-exp" lang="ko" aria-label="해설"></section></div>`;
  stage.append(sc);
  const now = performance.now();
  Object.assign(S, { card, fb: null, gradedAt: 0, shownAt: now, awayMs: 0, awayAt: document.hidden ? now : 0 });
  $('#q-star').setAttribute('aria-pressed', String(!!card.starred));
  $('#q-bar').classList.remove('is-judged');
  $('#q-verdict').innerHTML = '';
  if (!card.answered) loadDraft();
  drawHead();
  drawHint();
  drawCta();
  const clear = () => olds.forEach((o) => o.remove());
  if (animate && olds.length) slideAnim(olds[olds.length - 1], sc, clear);
  else clear();
  if (card.answered) {
    // 앱이 꺼졌다 켜진 직후: 이미 답한 카드면 채점표를 그대로 다시 그린다.
    S.fb = S.session.feedback();
    S.gradedAt = now - NEXT_LOCK;
    if (S.fb) reveal(false);
  }
}

function onCta() {
  if (!S.card) return;
  if (!S.fb) {
    grade();
    return;
  }
  if (performance.now() - S.gradedAt < NEXT_LOCK) return;
  const next = S.session.next();
  if (next) mount(next, true);
  else finish();
}

function showHint() {
  const h = S.session.hint();
  if (!h) return;
  S.card.hint = h;
  drawHint();
}

function onSheet(e) {
  if (!S.fb || !e.target.closest('.q-sheet')) return;
  const patch = patchOf(e, S.fb);
  if (!patch) return;
  const fb = S.session.adjust(patch);
  if (!fb) return;
  S.fb = fb;
  const y = scroller().scrollTop;
  drawSheet();
  scroller().scrollTop = y;
}

async function onClose() {
  saveDraft();
  const r = await openSheet({
    title: '그만할까요?',
    text: '푼 카드는 저장돼요. 홈에서 이어서 풀 수 있어요.',
    actions: [
      { id: 'stay', label: '계속 풀기', kind: 'primary' },
      { id: 'quit', label: '그만하기' },
    ],
  });
  if (r !== 'quit') return;
  clearTimeout(S.lockTimer);
  session.set(VIEW_KEY, null);
  nav.closeCover();
}

function finish({ fresh = false } = {}) {
  clearTimeout(S.lockTimer);
  const summary = S.session.summary();
  session.set(VIEW_KEY, null);
  session.set(DRAFT_KEY, null);
  S.card = null;
  nav.showResult(summary, { swap: !fresh });
}

export function open(sess, { swap = false, instant = false } = {}) {
  S.session = sess;
  const card = sess.current();
  if (!card) {
    finish({ fresh: !swap });
    return;
  }
  $('#q-stage').innerHTML = '';
  mount(card, false);
  session.set(VIEW_KEY, 'quiz');
  if (swap) nav.swapCover($('#s-quiz'));
  else nav.openCover($('#s-quiz'), { instant });
}

export function init() {
  $('#q-close').addEventListener('click', onClose);
  // 자판이 떠 있을 때 버튼을 누르면 칸이 먼저 초점을 잃어 화면이 움직이고 누름이 빗나간다. 누르는 순간에는 초점을 지킨다.
  $('#q-bar').addEventListener('pointerdown', (e) => {
    if (e.target.closest('button') && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) e.preventDefault();
  });
  $('#q-cta').addEventListener('click', onCta);
  $('#q-star').addEventListener('click', () => {
    if (!S.card) return;
    S.card.starred = ctx.engine.toggleStar(S.card.qid);
    $('#q-star').setAttribute('aria-pressed', String(S.card.starred));
  });
  $('#q-peek').addEventListener('click', (e) => {
    if (e.target.closest('#q-hint-btn') && S.card && !S.fb && !S.card.hint) showHint();
  });
  const stage = $('#q-stage');
  stage.addEventListener('click', onSheet);
  stage.addEventListener('input', () => {
    drawCta();
    saveDraft();
  });
  stage.addEventListener('keydown', (e) => {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이라 넘긴다.
    if (e.key !== 'Enter' || e.isComposing || e.keyCode === 229 || !e.target.classList.contains('cell-in')) return;
    e.preventDefault();
    const all = [...inputs(), ...(ideaBox() ? [ideaBox()] : [])];
    const next = all[all.indexOf(e.target) + 1];
    if (next) next.focus();
    else if (typedAny()) grade();
  });
  wireBody(stage, {
    open: (qid) => nav.openDetail(qid, S.fb ? S.fb.similar.map((s) => s.qid) : []),
    doubt: (qid) => ctx.engine.flagDoubt(qid),
  });
  // 화면을 내려 둔 시간은 응답 시간에서 뺀다.
  document.addEventListener('visibilitychange', () => {
    const now = performance.now();
    if (document.hidden) {
      S.awayAt = now;
      saveDraft();
    } else if (S.awayAt) {
      S.awayMs += now - S.awayAt;
      S.awayAt = 0;
    }
  });
}

