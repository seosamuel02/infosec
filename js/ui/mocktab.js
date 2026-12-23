// 모의고사 탭: 날짜와 상관없이 골라 시작하고, 풀던 것을 이어 가고, 지난 결과를 본다. 날짜는 권하는 날일 뿐이다.
import { $, html, icon, fmtMD } from './dom.js';
import { ctx, nav } from './ctx.js';
import { num, spanText } from './mockresult.js';

const row = (attrs, name, sub, value, off) => html`<button class="row" type="button" ${attrs} aria-disabled="${String(!!off)}">
  <span class="row-main"><b>${name}</b><span>${sub}</span></span>
  <span class="row-val">${value}${icon('chev', 'chev')}</span></button>`;

function subOf(p) {
  const when = p.day ? `${fmtMD(p.day)}쯤 추천` : '';
  if (p.kind === 'outside') return `${p.site}에서 풀고 점수만 적어요 · ${when}`;
  if (!p.ready) return `배운 단답 12장 · 서술 2장이 쌓이면 열려요 · ${when}`;
  return `${p.desc ? `${p.desc} · ` : ''}${when}`;
}

export function render() {
  const e = ctx.engine;
  const live = e.today().mock;
  const list = e.mockList();
  const past = e.mockResults().slice().reverse();
  $('#s-exam').innerHTML = html`<div class="scroll"><div class="weak-body fill">
    <header class="page-head" style="padding-left:2px;padding-right:2px">
      <h1 class="page-title">모의고사</h1>
      <p class="page-sub">시간을 재면서 답은 종이에 써요. 다 쓰면 모범답안을 보고 스스로 채점해요.</p>
    </header>
    ${live ? html`<p class="group-title">하는 중</p><div class="group">${row(
      html`data-act="resume"`, `${live.label} ${live.phase === 'grade' ? '채점 이어서 하기' : '이어서 풀기'}`,
      live.phase === 'grade' ? '문제는 다 풀었어요' : live.remainingMs > 0 ? '나와 있어도 시간은 흘러요' : '시간이 끝났어요',
      live.phase === 'solve' && live.remainingMs > 0 ? html`<b class="num">${Math.ceil(live.remainingMs / 60000)}분</b>` : '', false)}</div>` : ''}
    <p class="group-title">보기</p>
    <div class="group">${list.map((p) => row(html`data-variant="${p.variant}"`, p.label, subOf(p),
      p.done ? html`<b class="num">${num(p.done.pct)}점</b>` : html`<span class="num">${spanText(p.limitMs)}</span>`, !p.ready || !!live))}</div>
    <p class="group-note">안 푼 모의고사 문제는 카드 목록에 나오지 않아요. 풀고 나면 틀린 문항만 새 카드로 들어와요.</p>
    <p class="group-title">지난 결과</p>
    <div class="group">${past.length
      ? past.map((m) => row(html`data-result="${m.id}"`, m.label, `${fmtMD(m.day)}${m.outside ? ' · 점수만 적음' : ` · ${spanText(m.durationMs)}`}`, html`<b class="num">${num(m.pct)}점</b>`, false))
      : html`<p class="empty">아직 치른 모의고사가 없어요.</p>`}</div>
  </div></div>`;
}

export function init() {
  $('#s-exam').addEventListener('click', (ev) => {
    const b = ev.target.closest('[data-act],[data-variant],[data-result]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.result) nav.openMock({ result: b.dataset.result });
    else if (b.dataset.variant) nav.openMock({ variant: b.dataset.variant });
    else nav.openMock();
  });
}
