// 약점: 예정에 없는 연습을 고른다. 맞혀도 복습 단은 그대로고 틀리면 오늘 다시 나온다(엔진 규칙).
import { $, html, icon, pct } from './dom.js';
import { ctx, nav } from './ctx.js';

const row = (attrs, name, sub, value, off) => html`<button class="row" type="button" ${attrs} aria-disabled="${String(!!off)}">
  <span class="row-main"><b>${name}</b><span>${sub}</span></span>
  <span class="row-val">${value}${icon('chev', 'chev')}</span></button>`;
const count = (n) => html`<b class="num">${n}</b>장`;

export function render() {
  const t = ctx.engine.today();
  const w = t.weak;
  $('#s-weak').innerHTML = html`<div class="scroll"><div class="weak-body fill">
    <header class="page-head" style="padding-left:2px;padding-right:2px">
      <h1 class="page-title">약점</h1>
      <p class="page-sub">예정에 없는 연습이에요. 맞혀도 복습 일정은 그대로고, 틀리면 다시 나와요.</p>
    </header>
    <div class="q-spacer"></div>
    <p class="group-title">약한 단원</p>
    <div class="group">${w.units.length
      ? w.units.map((x) => row(html`data-mode="unit" data-unit="${x.unit}"`, x.unitKo, `최근 복습 ${x.n}번 중 ${x.clean}번 맞힘`, html`<b class="num">${pct(x.rate)}</b>`, false))
      : html`<p class="empty">복습 기록이 한 단원에 5번 이상 쌓이면 정답률이 낮은 단원 3개가 여기에 나와요.</p>`}</div>
    <p class="group-title">유형별</p>
    <div class="group">
      ${row(html`data-mode="type" data-type="s"`, '단답만', '한 장에 30초쯤', count(w.types.s), w.types.s === 0)}
      ${row(html`data-mode="type" data-type="e"`, '서술만', '배점이 가장 큰 유형 · 한 장에 1~2분', count(w.types.e), w.types.e === 0)}
      ${row(html`data-mode="type" data-type="c"`, '실무만', '로그 · 설정 · 코드를 보고 푸는 카드', count(w.types.c), w.types.c === 0)}
    </div>
    <p class="group-title">카드 묶음</p>
    <div class="group">
      ${row(html`data-mode="leech"`, '자주 틀리는 카드', '서로 다른 날 세 번 이상 틀린 카드', count(w.leech), w.leech === 0)}
      ${row(html`data-mode="todayWrong"`, '오늘 틀린 카드 다시', '오늘 틀렸거나 힌트를 본 카드', count(w.todayWrong), w.todayWrong === 0)}
      ${row(html`data-mode="starred"`, '별표한 카드', '문제 화면의 별로 표시해 둔 카드', count(w.starred), w.starred === 0)}
    </div>
  </div></div>`;
}

export function init() {
  $('#s-weak').addEventListener('click', (e) => {
    const b = e.target.closest('[data-mode]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    const opts = { mode: b.dataset.mode };
    if (b.dataset.unit) opts.unit = b.dataset.unit;
    if (b.dataset.type) opts.type = b.dataset.type;
    nav.startSession(opts);
  });
}
