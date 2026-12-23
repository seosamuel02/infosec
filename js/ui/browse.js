// 카드: 전체 카드를 번호판이나 목록으로 찾아본다. 누르면 상세가 열린다. 아직 안 푼 모의고사 문항은 나오지 않는다.
import { $, $$, html, icon } from './dom.js';
import { ctx, nav } from './ctx.js';

const FILTERS = [
  ['all', '전체'], ['new', '새 카드'], ['learning', '오늘 다시'], ['review', '복습 중'], ['mastered', '숙달'],
  ['leech', '자주 틀림'], ['starred', '별표'], ['doubt', '정답 의심'],
];
const TYPES = [['', '유형 전체'], ['s', '단답'], ['e', '서술'], ['c', '실무']];
const CELL = { mastered: 'k', box1: 'l', box2: 'l', box3: 'l', box4: 'l', relearn: 'm' };
const st = { view: 'list', query: '', filter: 'all', unit: '', type: '' };
let timer = 0;

function rows() {
  if (st.view === 'plate') return ctx.engine.list();
  return ctx.engine.list({ query: st.query, filter: { status: st.filter, unit: st.unit, type: st.type } });
}

function plateHTML(list) {
  return html`<ul class="legend" style="padding:0 2px">
      <li class="k"><i></i>숙달</li><li class="l"><i></i>복습 중</li><li class="m"><i></i>오늘 다시</li><li><i></i>새 카드</li>
    </ul>
    <div class="plate">${list.map((r) => html`<button type="button" class="${CELL[r.status] || ''}${r.leech ? ' lc' : ''}${r.starred ? ' sr2' : ''}" data-open="${r.qid}"
      aria-label="${r.no}번, ${r.typeKo}, ${r.statusLabel}${r.leech ? ', 자주 틀림' : ''}${r.starred ? ', 별표' : ''}">${r.no}</button>`)}</div>
    <p class="group-note">오른쪽 위 빨간 점은 자주 틀리는 카드, 왼쪽 위 파란 점은 별표한 카드예요.</p>`;
}

function listHTML(list) {
  if (!list.length) return html`<p class="empty">맞는 카드가 없어요.</p>`;
  return html`<p class="group-title" style="margin-top:0">${list.length}장</p>
    <div class="group">${list.map((r) => html`<button class="row qrow" type="button" data-open="${r.qid}">
      <span class="qn">${r.no}</span><span class="qt">${r.stem}</span>
      <span class="qs"><span class="type-${r.t}">${r.typeKo}</span><span>${r.statusLabel}</span>${r.leech ? html`<span style="color:var(--no)">자주 틀림</span>` : ''}${r.starred ? html`<span style="color:var(--accent)">별표</span>` : ''}</span>
    </button>`)}</div>`;
}

function drawBody() {
  const list = rows();
  $('#br-body').innerHTML = st.view === 'plate' ? plateHTML(list) : listHTML(list);
  return list;
}

export function render(opts) {
  if (opts && opts.view) st.view = opts.view;
  const units = ctx.engine.units();
  const all = ctx.engine.list();
  const n = (t) => all.filter((r) => r.t === t).length;
  $('#s-browse').innerHTML = html`<div class="scroll"><div class="fill">
    <header class="page-head">
      <h1 class="page-title">카드</h1>
      <p class="page-sub">전체 ${all.length}장 · 단답 ${n('s')} · 서술 ${n('e')} · 실무 ${n('c')}</p>
    </header>
    <div class="browse-top">
      <div class="seg" role="radiogroup" aria-label="보는 방식" style="--n:2;--i:${st.view === 'list' ? 0 : 1}">
        <span class="seg-thumb"></span>
        <button type="button" role="radio" aria-checked="${String(st.view === 'list')}" data-view="list">목록</button>
        <button type="button" role="radio" aria-checked="${String(st.view === 'plate')}" data-view="plate">번호판</button>
      </div>
      ${st.view === 'list'
        ? html`<label class="sr" for="br-q">카드 찾기</label>
            <input class="field" id="br-q" type="search" inputmode="search" enterkeyhint="search" autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"
              placeholder="문제 · 답 · 번호로 찾기" value="${st.query}">
            <div class="chips" role="group" aria-label="상태로 거르기">${FILTERS.map(
              ([id, label]) => html`<button type="button" aria-pressed="${String(st.filter === id)}" data-filter="${id}">${label}</button>`,
            )}</div>
            <div class="two">
              <label class="sr" for="br-unit">단원으로 거르기</label>
              <select class="field" id="br-unit">
                <option value="">단원 전체</option>
                ${units.map((u) => html`<option value="${u.unit}" ${st.unit === u.unit ? 'selected' : ''}>${u.unitKo} (${u.total})</option>`)}
              </select>
              <label class="sr" for="br-type">유형으로 거르기</label>
              <select class="field" id="br-type">${TYPES.map(([id, label]) => html`<option value="${id}" ${st.type === id ? 'selected' : ''}>${label}</option>`)}</select>
            </div>`
        : ''}
    </div>
    <div class="page" id="br-body"></div>
  </div></div>`;
  drawBody();
}

export function init() {
  const el = $('#s-browse');
  el.addEventListener('click', (e) => {
    const v = e.target.closest('[data-view]');
    if (v) {
      st.view = v.dataset.view;
      render();
      return;
    }
    const f = e.target.closest('[data-filter]');
    if (f) {
      st.filter = f.dataset.filter;
      for (const b of $$('[data-filter]', el)) b.setAttribute('aria-pressed', String(b === f));
      drawBody();
      return;
    }
    const o = e.target.closest('[data-open]');
    if (o) nav.openDetail(o.dataset.open, rows().map((r) => r.qid));
  });
  el.addEventListener('input', (e) => {
    if (e.target.id !== 'br-q') return;
    st.query = e.target.value;
    clearTimeout(timer);
    timer = setTimeout(drawBody, 140);
  });
  el.addEventListener('change', (e) => {
    if (e.target.id === 'br-unit') st.unit = e.target.value;
    else if (e.target.id === 'br-type') st.type = e.target.value;
    else return;
    drawBody();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'br-q') e.target.blur(); // 자판을 내려 결과를 보여 준다
  });
}
