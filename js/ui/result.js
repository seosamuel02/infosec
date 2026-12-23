// 세션 끝: 이번 세션에 한 일과 오늘 남은 양. 정답률을 크게 띄우지 않는다(새 문항이 많은 날은 낮게 나오는 것이 정상).
import { $, html, icon } from './dom.js';
import { ctx, nav } from './ctx.js';
import { lockInput } from './motion.js';
import { EXAM } from '../exam.js';

let sum = null;

// 시험 당일 워밍업 뒤에는 통계 대신 확인 목록만 보여 준다(learn_spec 11장). 이 뒤로는 앱을 다시 열지 않는다.
function renderExamDay() {
  $('#s-result').innerHTML = html`
    <div class="scroll"><div class="res-scroll fill">
      <h1 class="res-title">워밍업 끝<small>이제 앱을 닫고 시험장으로 가요.</small></h1>
      <section class="card" aria-labelledby="h-chk">
        <h2 id="h-chk">가기 전에</h2>
        <ul class="kv" style="margin-top:6px">
          <li>신분증</li><li>수험표</li><li>검은색 볼펜 두 자루</li><li>시험 시간<b>${EXAM.examMinutes}<small>분</small></b></li>
        </ul>
      </section>
      <section class="card" aria-labelledby="h-in">
        <h2 id="h-in">시험 중에</h2>
        <ul class="kv" style="margin-top:6px">
          <li>빈칸을 남기지 않아요. 정확한 말이 안 떠오르면 큰 개념이라도 써요.</li>
          <li>물어본 말에 밑줄을 긋고, 요구한 가짓수만 번호를 붙여 써요.</li>
          <li>이름 뒤에 설명을 한 문장 붙여요.</li>
          <li>실무형은 하나만 골라 써요.</li>
        </ul>
      </section>
    </div></div>
    <div class="foot"><button class="cta" type="button" data-act="done">닫기</button></div>`;
}

function render() {
  const s = sum;
  if (s.mode === 'warmup' && s.endedBy !== 'day-changed') {
    renderExamDay();
    return;
  }
  const t = ctx.engine.today();
  const r = s.remaining;
  // [이어서]는 방금 한 것이 오늘의 주 학습이고 남은 것이 있을 때만 둔다.
  const main = s.main || t.main;
  const next = s.mode === main.mode && main.remaining > 0 ? t.sizes.find((x) => x.size === t.lastSize) : null;
  const title = s.endedBy === 'day-changed' ? '날짜가 바뀌어 세션을 닫았어요' : s.goalMet ? '오늘 할 일을 다 했어요' : '세션을 마쳤어요';
  const small = s.goalMet ? '오늘은 여기까지예요.' : main.remaining > 0 ? `오늘 남은 할 일 ${main.remaining}장 · 약 ${main.estMinutes}분` : '';

  const rows = [];
  if (s.reviewFirst.total) rows.push(['복습 첫 시도 정답', html`${s.reviewFirst.correct} <small>/ ${s.reviewFirst.total}</small>`]);
  if (s.newCount) rows.push(['새 카드', html`${s.newCount}<small>장 · 처음에 맞힘 ${s.newClean}</small>`]);
  if (s.practice.total) rows.push([s.mode === 'today' ? '한 바퀴 정답' : '연습 정답', html`${s.practice.correct} <small>/ ${s.practice.total}</small>`]);
  if (s.relearned) rows.push(['다시 맞힌 카드', html`${s.relearned}<small>장</small>`]);
  if (s.carried) rows.push(['다음 세션에 다시 나올 카드', html`${s.carried}<small>장</small>`]);

  $('#s-result').innerHTML = html`
    <div class="scroll"><div class="res-scroll fill">
      <h1 class="res-title">${title}${small ? html`<small>${small}</small>` : ''}</h1>
      <section class="card" aria-labelledby="h-res">
        <h2 id="h-res">이번 세션</h2>
        <ul class="kv" style="margin-top:6px">${rows.map(([k, v]) => html`<li>${k}<b>${v}</b></li>`)}</ul>
      </section>
      ${!s.goalMet && main.mode === 'today' && r.total > 0
        ? html`<section class="card" aria-labelledby="h-left">
            <div class="row-between"><h2 id="h-left">오늘 남은 할 일</h2><p class="today-count">약 <b class="num">${r.estMinutes}</b>분</p></div>
            <ul class="today-list" style="margin-top:12px">
              <li>복습<b class="num">${r.review + r.sweep}</b></li><li>새 카드<b class="num">${r.new}</b></li><li>다시<b class="num">${r.relearn}</b></li>
            </ul>
          </section>`
        : ''}
      ${s.wrong.length
        ? html`<p class="group-title">틀렸거나 힌트를 본 카드 ${s.wrong.length}장</p>
            <div class="group">${s.wrong.map(
              (w) => html`<button class="row qrow" type="button" data-open="${w.qid}"><span class="qn">${w.no}</span><span class="qt">${w.stem}</span>${icon('chev', 'chev')}</button>`,
            )}</div>`
        : ''}
    </div></div>
    <div class="foot">
      ${next && next.count > 0
        ? html`<button class="cta" type="button" data-act="more">이어서 ${next.count}장<small>약 ${next.minutes}분</small></button>
            <button class="cta alt" type="button" data-act="done">끝</button>`
        : main.remaining === 0
          ? html`<button class="cta" type="button" data-act="extra">더 풀기<small>안 푼 · 자주 틀린 카드부터</small></button>
            <button class="cta alt" type="button" data-act="done">${s.goalMet ? '홈으로' : '끝'}</button>`
          : html`<button class="cta" type="button" data-act="done">${s.goalMet ? '홈으로' : '끝'}</button>`}
    </div>`;
}

function onClick(e) {
  const b = e.target.closest('[data-act],[data-open]');
  if (!b || !sum) return;
  if (b.dataset.open) {
    nav.openDetail(b.dataset.open, sum.wrong.map((w) => w.qid));
  } else if (b.dataset.act === 'extra') {
    const t = ctx.engine.today();
    if (!nav.startSession({ mode: 'more', size: t.lastSize }, { swap: true })) nav.closeCover();
  } else if (b.dataset.act === 'more') {
    const t = ctx.engine.today();
    if (!nav.startSession({ mode: t.main.mode, size: t.lastSize }, { swap: true })) nav.closeCover();
  } else nav.closeCover();
}

export function init() {
  $('#s-result').addEventListener('click', onClick);
}

export function show(summary, { swap = false } = {}) {
  sum = summary;
  render();
  if (swap && nav.depth() > 0) nav.swapCover($('#s-result'));
  else nav.openCover($('#s-result'));
  // '끝내기'를 두 번 눌러 같은 자리의 [이어서]까지 눌리지 않게 조금 더 잠근다.
  lockInput(650);
}
