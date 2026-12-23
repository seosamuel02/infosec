// 모의고사: 시작 시트 → 풀이(문제만 보고 종이에 씀) → 스스로 채점 → 결과.
// 문항 구성 · 점수 · 일정 반영은 엔진이 한다. 여기서는 보여 주고 누름을 받는다.
import { $, $$, html, icon } from './dom.js';
import { ctx, nav } from './ctx.js';
import { anim, reduced, slideAnim, lockInput } from './motion.js';
import { bodyHTML, sheetHTML, expHTML, patchOf } from './qview.js';
import { openSheet, confirmSheet, closeSheets, toast } from './sheet.js';
import { drawResult, spanText, num, maxOf } from './mockresult.js';
import { TYPE_NAME, storageKey } from '../exam.js';
import { syncSoon } from './devsync.js';

const LOW_MS = 10 * 60000; // 남은 시간이 이보다 적으면 빨갛게
const VIEW_KEY = storageKey('view');
const M = { mock: null, phase: 'solve', i: 0, total: 0, timer: 0, result: null, view: null, told: false };

const screen = () => $('#s-mock');
const panel = () => $('#mk-stage > .q-scroll:not([data-old])');

function remember(on) {
  try {
    if (on) sessionStorage.setItem(VIEW_KEY, 'mock');
    else if (sessionStorage.getItem(VIEW_KEY) === 'mock') sessionStorage.removeItem(VIEW_KEY);
  } catch {
    // 못 적어도 홈의 '이어서 풀기'로 돌아올 수 있다.
  }
}

// ── 시작 ──
async function startSheet(variant) {
  const e = ctx.engine;
  const p = e.mockPlan(variant);
  if (p.kind === 'outside') return outsideSheet(p);
  if (!p.ready) {
    toast('배운 카드가 더 쌓이면 볼 수 있어요.');
    return null;
  }
  const n = ['s', 'e', 'c'].filter((t) => p.count[t]).map((t) => `${TYPE_NAME[t]} ${p.count[t]}`).join(' · ');
  const r = await openSheet({
    title: p.label,
    text: [`${n} · ${spanText(p.limitMs)}`],
    body: html`<ul class="mk-rules">
      <li>종이와 검은색 볼펜을 준비해요. 앱에는 답을 적지 않아요.</li>
      <li>시작하면 시간이 흘러요. 앱을 내려도 멈추지 않아요.</li>
      ${p.count.c > 1 ? html`<li>실무형은 두 문항을 다 읽고 하나만 골라 써요. 고른 것만 채점해요.</li>` : ''}
      <li>다 쓰면 모범답안을 보면서 맞게 쓴 것만 눌러 채점해요.</li>
      ${p.done ? html`<li>전에 한 번 푼 모의고사예요(${num(p.done.pct)}점). 외운 문제라 점수가 높게 나와요.</li>` : ''}
      ${e.today().session ? html`<li>풀던 세션은 닫혀요. 답한 것은 저장돼 있어요.</li>` : ''}</ul>`,
    actions: [{ id: 'start', label: '시작', kind: 'primary' }, { id: 'close', label: '닫기' }],
  });
  if (r !== 'start') return null;
  const mock = e.startMock({ variant });
  if (mock) enter(mock);
  else toast('낼 문항이 없어요.');
  return null;
}

// 본문을 앱에 넣을 수 없는 회차: 그 사이트를 열어 풀고, 유형별 점수만 적는다.
async function outsideSheet(p) {
  const r = await openSheet({
    title: p.label,
    text: [`이 회차는 ${p.site}에서 직접 봐야 해요. 3시간을 재고 종이에 푼 다음, 그 사이트의 답을 보고 채점해요.`],
    actions: [
      // 시트가 닫히기를 기다렸다 열면 사파리가 새 창을 막을 수 있어, 누르는 순간에 연다.
      { id: 'open', label: `${p.site} 열기`, kind: 'primary', run: (close) => { window.open(p.url, '_blank', 'noopener'); close('open'); } },
      { id: 'score', label: '점수 적기' },
      { id: 'close', label: '닫기' },
    ],
  });
  if (r === 'score') scoreSheet(p);
}

async function scoreSheet(p) {
  const got = { s: '', e: '', c: '' };
  const r = await openSheet({
    title: '점수 적기',
    body: html`<div class="group" style="background:var(--fill)">${['s', 'e', 'c'].map((t) => html`<div class="row"><label class="row-main" for="os-${t}"><b>${TYPE_NAME[t]}</b><span>${maxOf(t)}점 만점</span></label>
      <input class="field" id="os-${t}" data-t="${t}" type="text" inputmode="decimal" autocomplete="off" style="width:96px;text-align:right"></div>`)}</div>`,
    actions: [{ id: 'save', label: '저장', kind: 'primary' }, { id: 'close', label: '취소' }],
    onMount: (sheet) => sheet.addEventListener('input', (e) => {
      if (e.target.dataset.t) got[e.target.dataset.t] = e.target.value;
    }),
  });
  if (r !== 'save') return;
  const bad = ['s', 'e', 'c'].find((t) => !/^\d+(\.\d)?$/.test(got[t].trim()) || Number(got[t]) > maxOf(t));
  if (bad) {
    toast(`${TYPE_NAME[bad]} 점수를 0에서 ${maxOf(bad)} 사이로 적어 주세요.`);
    return;
  }
  const res = ctx.engine.saveOutside(p.variant, { s: Number(got.s), e: Number(got.e), c: Number(got.c) });
  if (res) {
    showResult(res);
    syncSoon();
  }
}

// ── 풀이 · 채점 화면 ──
function shellHTML() {
  return html`
    <div class="q-head">
      <header class="q-top">
        <button class="icon-btn pressable" type="button" data-act="close" aria-label="나가기"><span>${icon('close')}</span></button>
        <button class="mk-status" type="button" data-act="list" aria-label="문항 목록 열기">
          <span class="q-count num"><b id="mk-now"></b> / ${M.total}</span><span class="mk-left"><span class="mk-time num" id="mk-time"></span></span>
        </button>
        <span class="icon-btn" aria-hidden="true"></span>
      </header>
      <div class="bar mk-bar" id="mk-bar" role="img"><i></i></div>
    </div>
    <div class="q-stage" id="mk-stage"></div>
    <footer class="q-bar"><div class="mk-nav">
      <button class="cta alt" type="button" data-act="prev">이전</button>
      <button class="cta" type="button" data-act="next">다음</button>
    </div></footer>`;
}

function clockText(ms) {
  const s = Math.max(0, Math.ceil(Math.abs(ms) / 1000));
  const h = Math.floor(s / 3600);
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(Math.floor((s % 3600) / 60))}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}

function drawTime() {
  const el = $('#mk-time');
  if (!el || !M.mock) return;
  if (M.phase === 'grade') {
    const s = M.mock.score();
    el.textContent = `${num(s.got)}점`;
    el.classList.remove('low');
    return;
  }
  const ms = M.mock.remainingMs();
  el.textContent = ms >= 0 ? `${clockText(ms)} 남음` : `${clockText(ms)} 넘김`;
  el.classList.toggle('low', ms <= LOW_MS);
  if (ms <= 0 && !M.told) {
    M.told = true;
    toast('시간이 끝났어요. 쓰던 답까지만 쓰고 채점해요.', { ms: 6000 });
  }
}

function stopTimer() {
  clearInterval(M.timer);
  M.timer = 0;
}

const order = () => (M.phase === 'grade' ? M.mock.gradeOrder() : Array.from({ length: M.total }, (_, i) => i));

function contentHTML(v) {
  const chips = [];
  if (v.picked) chips.push({ text: '고른 문항', cls: 'ok' });
  const pick = M.phase === 'solve' && v.t === 'c' && v.choices > 1
    ? html`<button class="btn-pick ${v.picked ? 'on' : ''}" type="button" data-act="choose" aria-pressed="${String(!!v.picked)}">${v.picked ? '이 문항으로 채점해요' : '이 문항으로 할게요'}</button>` : '';
  return html`<div class="q-body ${M.phase === 'grade' ? 'is-judged' : ''}" lang="ko">
    <div class="q-meta"><span class="q-no">${v.index + 1}번</span><span class="chip type-${v.t}">${v.typeKo} ${v.points}점</span>${chips.map((c) => html`<span class="chip ${c.cls}">${c.text}</span>`)}</div>
    ${bodyHTML(v, { meta: false })}${pick}
    ${M.phase === 'grade' ? html`<div class="q-sheet">${sheetHTML(v, { paper: true })}</div><section class="q-exp">${expHTML({ ...v, similar: [] }, v, { doubt: null })}</section>` : ''}</div>`;
}

function show(i, dir) {
  const v = M.mock.goto(i);
  if (!v) {
    gone();
    return;
  }
  M.i = i;
  M.view = v;
  const stage = $('#mk-stage');
  const olds = $$('.q-scroll', stage);
  for (const o of olds) {
    o.dataset.old = '1';
    o.style.pointerEvents = 'none';
    o.setAttribute('aria-hidden', 'true');
  }
  const sc = document.createElement('div');
  sc.className = 'scroll q-scroll';
  sc.innerHTML = contentHTML(v);
  stage.append(sc);
  const clear = () => olds.forEach((o) => o.remove());
  if (dir && olds.length) slideAnim(olds[olds.length - 1], sc, clear, dir);
  else clear();
  const list = order();
  const at = list.indexOf(i);
  $('#mk-now').textContent = String(i + 1);
  const bar = $('#mk-bar');
  bar.firstElementChild.style.setProperty('--v', `${((at + 1) / list.length) * 100}%`);
  bar.setAttribute('aria-label', `${list.length}문항 중 ${at + 1}번째`);
  $('[data-act="prev"]', screen()).setAttribute('aria-disabled', String(at <= 0));
  $('[data-act="next"]', screen()).textContent = at < list.length - 1 ? '다음' : M.phase === 'grade' ? '점수 확정' : '다 썼어요';
  drawTime();
}

function redraw(v) {
  if (!v) {
    gone();
    return;
  }
  M.view = v;
  const sc = panel();
  const y = sc.scrollTop;
  if (M.phase === 'grade') $('.q-sheet', sc).innerHTML = html`${sheetHTML(v, { paper: true })}`;
  else sc.innerHTML = contentHTML(v);
  sc.scrollTop = y;
  drawTime();
}

async function overview() {
  const rows = M.mock.overview();
  const r = await openSheet({
    title: '문항 목록',
    body: html`<div class="mk-grid">${rows.map((x) => html`<button type="button" data-go="${x.index}" ${x.skipped ? 'disabled' : ''}
      class="${x.skipped ? 'sk' : M.phase === 'grade' ? (x.touched ? 'a' : '') : x.seen ? 'a' : ''}${x.picked ? ' f' : ''}${x.index === M.i ? ' cur' : ''}"
      aria-label="${x.index + 1}번 ${TYPE_NAME[x.t]}${x.picked ? ', 고른 문항' : ''}">${x.index + 1}</button>`)}</div>
      <p style="font-size:14px">1~12번 단답, 그다음 서술, 마지막이 실무예요.</p>`,
    actions: M.phase === 'solve' ? [{ id: 'end', label: '다 썼어요, 채점하기', kind: 'primary' }, { id: 'stay', label: '계속 풀기' }] : [{ id: 'stay', label: '계속 채점하기', kind: 'primary' }],
    onMount: (sheet, close) => sheet.addEventListener('click', (ev) => {
      const b = ev.target.closest('[data-go]');
      if (b && !b.disabled) close(`go:${b.dataset.go}`);
    }),
  });
  if (!M.mock || !r) return;
  if (r.startsWith('go:')) show(+r.slice(3), 0);
  else if (r === 'end') endSolve();
}

async function endSolve() {
  const info = M.mock.info();
  const needPick = info.cases.length > 1 && info.pick == null;
  const r = await openSheet({
    title: needPick ? '실무형을 아직 안 골랐어요' : '채점할까요?',
    text: needPick
      ? `${info.cases.map((i) => `${i + 1}번`).join('과 ')} 가운데 답을 쓴 문항을 골라 주세요. 안 고르면 앞 문항으로 채점해요.`
      : '채점을 시작하면 모범답안이 보여서 풀이로 돌아갈 수 없어요.',
    actions: needPick
      ? [{ id: 'pick', label: '고르러 가기', kind: 'primary' }, { id: 'grade', label: '앞 문항으로 채점' }]
      : [{ id: 'grade', label: '채점하기', kind: 'primary' }, { id: 'stay', label: '계속 풀기' }],
  });
  if (!M.mock) return;
  if (r === 'pick') show(info.cases[0], 0);
  else if (r === 'grade' && M.mock.toGrade()) {
    M.phase = 'grade';
    lockInput(400);
    show(M.mock.gradeOrder()[0], 1);
    toast('종이에 쓴 답을 보고, 맞게 쓴 것만 눌러 주세요.', { ms: 5000 });
  }
}

async function confirmSubmit() {
  const s = M.mock.score();
  const left = M.mock.overview().filter((x) => !x.skipped && !x.touched).length;
  const r = await openSheet({
    title: `${num(s.got)} / ${num(s.max)}점으로 확정할까요?`,
    text: left ? `아무것도 누르지 않은 문항이 ${left}개 있어요. 그 문항은 0점이에요.` : '확정하면 결과가 저장되고, 틀린 문항이 새 카드로 들어가요.',
    actions: [{ id: 'ok', label: '확정', kind: 'primary' }, { id: 'stay', label: '더 채점하기' }],
  });
  if (r === 'ok' && M.mock) finish();
}

const confirmDrop = () =>
  confirmSheet({ title: '기록하지 않고 그만둘까요?', text: '이 모의고사는 결과가 남지 않아요. 나중에 처음부터 다시 볼 수 있어요.', ok: '그만두기', cancel: '돌아가기', danger: true });

async function onClose() {
  const r = await openSheet({
    title: M.phase === 'grade' ? '채점을 멈출까요?' : '모의고사를 나갈까요?',
    text: M.phase === 'grade' ? '여기까지 채점한 것은 남아 있어요. 모의고사 탭에서 이어서 할 수 있어요.' : '나가 있어도 시간은 계속 흘러요. 모의고사 탭에서 이어서 풀 수 있어요.',
    actions: [{ id: 'stay', label: '계속하기', kind: 'primary' }, { id: 'leave', label: '잠깐 나가기' }, { id: 'drop', label: '기록하지 않고 그만두기' }],
  });
  if (!M.mock) return;
  if (r === 'leave') leave();
  else if (r === 'drop' && (await confirmDrop()) && M.mock) {
    ctx.engine.abandonMock();
    leave();
    toast('모의고사를 그만뒀어요.');
  }
}

// 모의고사를 하는 동안에는 답이 보이는 화면과 다른 세션을 열지 않는다. 막았으면 true. shell이 문항 상세 · 세션 시작 앞에서 부른다.
export function blocked() {
  const live = ctx.engine.today().mock;
  if (!live) return false;
  if (!$('#sheets').children.length) askLive(live);
  return true;
}

async function askLive(live) {
  const r = await openSheet({
    title: live.phase === 'grade' ? '채점하던 모의고사가 있어요' : '모의고사를 푸는 중이에요',
    text: '이 모의고사를 마치거나 그만둬야 다른 카드를 풀 수 있어요.',
    actions: [{ id: 'go', label: live.phase === 'grade' ? '채점 이어서 하기' : '이어서 풀기', kind: 'primary' }, { id: 'drop', label: '기록하지 않고 그만두기' }],
  });
  if (r === 'go') open();
  else if (r === 'drop' && (await confirmDrop()) && ctx.engine.today().mock) {
    ctx.engine.abandonMock();
    nav.refresh();
    toast('모의고사를 그만뒀어요.');
  }
}

function leave() {
  M.mock = null;
  stopTimer();
  remember(false);
  nav.closeCover();
}

// 엔진에 진행 중인 모의고사가 더는 없다(다른 창에서 마쳤거나 기록을 가져온 경우).
function gone() {
  closeSheets();
  leave();
  toast('이 모의고사는 이미 끝났어요.');
}

function finish() {
  const mock = M.mock;
  M.mock = null;
  stopTimer();
  closeSheets();
  remember(false);
  const r = mock.submit();
  if (!r) {
    nav.closeCover();
    return;
  }
  showResult(r);
  syncSoon(); // 기기 연동을 켜 둔 경우 결과를 곧 맞춘다
}

function showResult(r) {
  M.result = r;
  const el = screen();
  drawResult(el, r);
  lockInput(500); // 확정을 누르던 자리에 결과 화면의 버튼이 온다
  if (el.hidden) nav.openCover(el);
  else if (!reduced()) anim(el, [{ opacity: 0.3 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
}

function enter(mock, { instant = false } = {}) {
  const info = mock.info();
  Object.assign(M, { mock, phase: info.phase, result: null, total: info.total, told: mock.remainingMs() <= 0 });
  const el = screen();
  el.innerHTML = shellHTML();
  remember(true);
  const list = order();
  show(list.includes(info.index) ? info.index : list[0], 0);
  stopTimer();
  M.timer = setInterval(drawTime, 500);
  if (el.hidden) nav.openCover(el, { instant });
}

// 홈 · 모의고사 탭에서 부른다. result: 지난 결과의 id, variant: 새로 볼 모의고사
export function open({ instant = false, result = null, variant = null } = {}) {
  if (result) {
    const r = ctx.engine.mockResult(result);
    if (r) showResult(r);
    return;
  }
  const live = ctx.engine.resumeMock();
  if (live) enter(live, { instant });
  else if (variant) startSheet(variant);
  else nav.tab('exam');
}

function onClick(e) {
  const link = e.target.closest('[data-open]');
  if (link && M.result && !M.mock) {
    nav.openDetail(link.dataset.open, M.result.items.filter((x) => !x.ok).map((x) => x.qid));
    return;
  }
  const b = e.target.closest('[data-act]');
  if (b && b.getAttribute('aria-disabled') !== 'true') {
    const act = b.dataset.act;
    if (act === 'done') nav.closeCover();
    if (!M.mock) return;
    if (act === 'close') onClose();
    else if (act === 'list') overview();
    else if (act === 'choose') redraw(M.mock.choose(M.i));
    else if (act === 'prev' || act === 'next') {
      const list = order();
      const at = list.indexOf(M.i) + (act === 'next' ? 1 : -1);
      if (at < 0) return;
      if (at < list.length) show(list[at], act === 'next' ? 1 : -1);
      else if (M.phase === 'grade') confirmSubmit();
      else endSolve();
    }
    return;
  }
  if (!M.mock || M.phase !== 'grade' || !e.target.closest('.q-sheet')) return;
  const patch = patchOf(e, M.view);
  if (patch) redraw(M.mock.adjust(M.i, patch));
}

export function init() {
  screen().addEventListener('click', onClick);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) drawTime();
  });
}
