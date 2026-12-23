// 진행: 유형별 환산 점수, 상태별 카드, 새 카드, 복습 정답률, 약한 단원, 공부한 시간과 날. 예상 합격 확률은 만들지 않는다.
import { $, html, icon, pct, fmtMD, dayParts } from './dom.js';
import { ctx, nav } from './ctx.js';
import { num, spanText } from './mockresult.js';
import { TYPE_NAME } from '../exam.js';

const w = (n, total) => `--w:${total ? (n / total) * 100 : 0}%`;

function scoreCard(p) {
  const s = p.score;
  const all = ['s', 'e', 'c'];
  const ready = all.every((t) => s[t].enough);
  const sum = all.reduce((a, t) => a + (s[t].got || 0), 0);
  return html`<section class="card" aria-labelledby="h-sc">
    <h2 id="h-sc">복습 성적을 시험 배점으로 바꾸면</h2>
    ${ready ? html`<p class="big" style="margin-top:8px">${num(sum)}<small>/ 100점 · 합격선 ${p.passPct}점</small></p>` : ''}
    <ul class="kv" style="margin-top:6px">${all.map((t) => html`<li>${TYPE_NAME[t]}<b>${s[t].enough ? num(s[t].got) : '아직'}<small> / ${s[t].max}점</small></b></li>`)}</ul>
    <p class="desc">${ready ? '날짜를 바꿔 다시 풀었을 때 얻은 점수의 평균이에요. ' : '복습 기록이 조금 더 쌓이면 나와요. '}배운 카드 안에서의 점수라, 처음 보는 문제가 섞이는 실제 시험보다 높게 나와요.</p>
  </section>`;
}

function statusCard(c) {
  const parts = [
    ['s-m', '숙달', c.mastered], ['s-4', '복습 4단', c.box4], ['s-3', '복습 3단', c.box3], ['s-2', '복습 2단', c.box2],
    ['s-1', '복습 1단', c.box1], ['s-re', '오늘 다시', c.learning], ['', '새 카드', c.new],
  ];
  return html`<section class="card" aria-labelledby="h-st">
    <div class="row-between"><h2 id="h-st">상태별 카드</h2><p class="today-count">${c.total}장</p></div>
    <div class="stack" role="img" aria-label="${parts.map(([, k, n]) => `${k} ${n}`).join(', ')}">${parts.map(([cls, , n]) => (n ? html`<i class="${cls}" style="${w(n, c.total)}"></i>` : ''))}</div>
    <ul class="lg">${parts.map(([cls, k, n]) => html`<li><i class="${cls}"></i>${k} <b>${n}</b></li>`)}</ul>
    <p class="desc">맞힐 때마다 1일, 3일, 7일, 21일 뒤로 멀어지고, 그것까지 맞히면 숙달이에요. 실무는 3일, 14일이에요.</p>
  </section>`;
}

function intakeText(it) {
  if (it.remaining === 0) return it.extra ? `핵심 카드는 모두 한 번씩 봤어요. 여유 카드 ${it.extra}장이 하루 시간이 남는 만큼 나와요.` : '새 카드를 모두 한 번씩 봤어요.';
  const head = it.beforeStart ? `${fmtMD(it.startDay)}부터 새 카드를 넣어요. ` : it.restDay ? '오늘은 쉬는 날이라 새 카드를 넣지 않아요. ' : '';
  if (it.avgPerDay == null) return `${head}새 카드를 넣을 날이 남아 있지 않아요. 홈의 [새 카드 더]나 [더 풀기]로 볼 수 있어요.`;
  if (it.late) return `${head}마감(${fmtMD(it.endDay)})이 지나 남은 카드를 시험 이틀 전까지 나눠 넣어요. 하루 ${it.avgPerDay}장쯤이에요.`;
  return `${head}${fmtMD(it.endDay)}까지 하루 ${it.avgPerDay}장이면 다 봐요. 하루 시간이 남으면 더 나와요.${it.extra ? ` 여유 카드 ${it.extra}장은 그다음이에요.` : ''}`;
}

const intakeCard = (p) => html`<section class="card" aria-labelledby="h-in">
    <h2 id="h-in">새 카드</h2>
    <p class="big" style="margin-top:8px">${p.intake.remaining}<small>장 남음</small></p>
    <p class="desc">${intakeText(p.intake)}</p>
  </section>`;

function accuracyCard(p) {
  const a = p.reviewAccuracy;
  return html`<section class="card" aria-labelledby="h-acc">
    <h2 id="h-acc">복습 첫 시도 정답률</h2>
    ${a.rate == null
      ? html`<p class="desc">아직 복습 기록이 없어요. 어제 배운 카드를 오늘 다시 풀면 여기에 나와요.</p>`
      : html`<p class="big" style="margin-top:8px">${pct(a.rate)}<small>최근 ${a.days}일 · ${a.clean} / ${a.total}</small></p>
          <p class="desc">날짜를 바꿔 다시 풀었을 때 첫 시도에 맞힌 비율이에요. 80% 안팎이면 간격이 알맞은 거예요.</p>`}
  </section>`;
}

function mockCard(p) {
  if (!p.mocks.length) return '';
  return html`<section class="card" aria-labelledby="h-mk">
    <h2 id="h-mk">모의고사</h2>
    <div class="rows">${p.mocks.map((m) => html`<button class="row" type="button" data-mock="${m.id}">
      <span class="row-main"><b>${m.label}</b><span>${fmtMD(m.day)}${m.outside ? '' : ` · ${spanText(m.durationMs)}`}</span></span>
      <span class="row-val"><b class="num">${num(m.pct)}점</b>${icon('chev', 'chev')}</span></button>`)}</div>
    <p class="desc">합격선 ${p.passPct}점 · 목표 ${p.targetPct}점. 스스로 채점한 점수는 실제와 10점쯤 어긋날 수 있어요.</p>
  </section>`;
}

function timeCard(p) {
  const days = p.minutes;
  const max = Math.max(1, ...days.map((d) => d.min));
  const today = days.length ? days[days.length - 1].min : 0;
  return html`<section class="card" aria-labelledby="h-tm">
    <h2 id="h-tm">공부한 시간</h2>
    <p class="big" style="margin-top:8px">${today}<small>분 · 오늘</small></p>
    ${days.length > 1
      ? html`<div class="mini-bars" role="img" aria-label="${days.map((d) => `${fmtMD(d.day)} ${d.min}분`).join(', ')}">${days.map(
          (d) => html`<i class="${d.min ? 'on' : ''}" style="--h:${Math.round((d.min / max) * 100)}%"></i>`,
        )}</div>`
      : ''}
    <p class="desc">최근 14일 동안 카드를 푼 시간이에요. 지금은 하루 ${p.targetMinutes}분에 맞춰 분량을 정해요.</p>
  </section>`;
}

function calendarCard(p) {
  const cell = (d) => {
    const parts = dayParts(d.day);
    const cls = [d.isExam ? 'ex' : d.goalMet ? 'gm' : d.studied ? 'st' : '', d.isToday ? 'td' : '', d.restDay ? 'rs' : '', d.mock ? 'mk' : ''].join(' ');
    const label = `${fmtMD(d.day)}${d.isExam ? ' 시험일' : d.goalMet ? ' 목표 채움' : d.studied ? ' 학습함' : ''}${d.mock ? ' 모의고사' : ''}${d.isToday ? ' 오늘' : ''}`;
    return html`<li class="${cls}" aria-label="${label}"><b>${parts.d}</b></li>`;
  };
  // 달마다 요일을 맞춘 달력. 석 달이 넘어 한 줄로 늘어놓으면 읽기 어렵다.
  const months = [];
  for (const d of p.calendar) {
    const key = d.day.slice(0, 7);
    if (!months.length || months.at(-1).key !== key) months.push({ key, days: [] });
    months.at(-1).days.push(d);
  }
  const WD = '일월화수목금토';
  return html`<section class="card" aria-labelledby="h-cal">
    <h2 id="h-cal">학습한 날</h2>
    ${months.map((m) => {
      const lead = WD.indexOf(dayParts(m.days[0].day).wd);
      return html`<h3 class="cal-m">${Number(m.key.slice(5))}월</h3><ul class="cal7">${Array.from({ length: lead }, () => html`<li class="pad" aria-hidden="true"></li>`)}${m.days.map(cell)}</ul>`;
    })}
    <ul class="lg" style="margin-top:12px">
      <li><i class="s-m"></i>목표 채움</li><li><i class="s-1"></i>학습함</li><li><i class="mk-dot"></i>모의고사 추천일</li>
    </ul>
  </section>`;
}

export function render() {
  const p = ctx.engine.progress();
  const due = p.today.due;
  const head = p.dDay > 0 ? `시험까지 ${p.dDay}일` : p.dDay === 0 ? '오늘 시험' : '시험이 끝났어요';
  $('#s-stats').innerHTML = html`<div class="scroll"><div class="fill">
    <header class="page-head">
      <h1 class="page-title">진행</h1>
      <p class="page-sub">${head} · ${due.total > 0 ? `오늘 남은 ${due.total}장, 약 ${p.today.estMinutes}분` : '오늘 남은 할 일 없음'}</p>
    </header>
    <div class="page">
      ${scoreCard(p)}
      ${statusCard(p.counts)}
      ${intakeCard(p)}
      ${accuracyCard(p)}
      <p class="group-title">약한 단원</p>
      <div class="group">${p.weakUnits.length
        ? p.weakUnits.map((x) => html`<button class="row" type="button" data-unit="${x.unit}">
            <span class="row-main"><b>${x.unitKo}</b><span>최근 복습 ${x.n}번 중 ${x.clean}번 맞힘 · 누르면 연습</span></span>
            <span class="row-val"><b class="num">${pct(x.rate)}</b>${icon('chev', 'chev')}</span></button>`)
        : html`<p class="empty">복습 기록이 한 단원에 5번 이상 쌓이면 나와요.</p>`}</div>
      <p class="group-title">자주 틀리는 카드${p.leeches.length ? ` ${p.leeches.length}장` : ''}</p>
      <div class="group">${p.leeches.length
        ? p.leeches.slice(0, 20).map((x) => html`<button class="row qrow" type="button" data-open="${x.qid}">
            <span class="qn">${x.no}</span><span class="qt">${x.stem}</span><span class="qs">${x.lapses}번${icon('chev', 'chev')}</span></button>`)
        : html`<p class="empty">아직 없어요. 서로 다른 날 세 번 이상 틀린 카드가 여기에 모여요.</p>`}</div>
      ${mockCard(p)}
      ${timeCard(p)}
      ${calendarCard(p)}
      ${p.afterSweep ? html`<p class="group-note">다음 복습일이 ${fmtMD(p.sweepDay)} 뒤인 카드 ${p.afterSweep}장은 시험 전 전체 한 바퀴에서 다시 봐요.</p>` : ''}
    </div>
  </div></div>`;
}

export function init() {
  $('#s-stats').addEventListener('click', (e) => {
    const t = e.target.closest('[data-unit]');
    if (t) {
      nav.startSession({ mode: 'unit', unit: t.dataset.unit });
      return;
    }
    const m = e.target.closest('[data-mock]');
    if (m) {
      nav.openMock({ result: m.dataset.mock });
      return;
    }
    const o = e.target.closest('[data-open]');
    if (o) nav.openDetail(o.dataset.open, ctx.engine.progress().leeches.map((x) => x.qid));
  });
}
