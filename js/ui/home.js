// 홈: 오늘 할 일을 보고 세션을 시작한다. 숫자는 전부 엔진(today)에서 온다.
import { $, $$, html, icon, fmtExam, fmtMD, dayParts } from './dom.js';
import { ctx, nav, saveText } from './ctx.js';
import { anim, spring, reduced, haptic, countTo } from './motion.js';
import { toast } from './sheet.js';
import { lastBackupAt } from './backup.js';
import { EXAM } from '../exam.js';

const SIZES = [5, 15, 30, 999]; // 분. 999 = 끝까지
const sizeText = (n) => (n === 999 ? '끝까지' : `${n}분`);
const CELL = { mastered: 'k', box1: 'l', box2: 'l', box3: 'l', box4: 'l', relearn: 'm' };
const MODE_LABEL = {
  leech: '자주 틀리는 카드', unit: '약한 단원', type: '유형별 연습', todayWrong: '오늘 틀린 카드', starred: '별표한 카드',
  final: '최종 점검', warmup: '워밍업', more: '더 풀기',
};
const DAY = 86400000;

let size = 30;
let last = null; // 지난번에 그린 값(바뀐 것만 움직이려고)

export function init() {
  const el = $('#s-home');
  el.innerHTML = html`<div class="scroll"><div class="home-scroll fill" id="home-body"></div></div>
    <div class="home-start" id="home-start"></div>`;
  el.addEventListener('click', onClick);
}

function title(t) {
  if (t.dDay > 0) return html`시험까지<span class="num">${t.dDay}</span>일`;
  return t.dDay === 0 ? '오늘 시험이에요' : '시험이 끝났어요';
}

// 날짜별 안내 한 줄은 엔진이 준다.
const guideText = (t) => t.guide;

// 공부 시작일 전(phase 'before')에만 보이는 카드: 언제 시작하는지와 일정 전체(today().schedule).
// 이때는 할 일이 없고, 앱을 열기만 해서는 기록이 바뀌지 않는다(엔진). 풀고 싶으면 첫 버튼 [미리 풀기]로 바로 푼다.
function beforeCard(t) {
  if (t.phase !== 'before') return '';
  const s = t.schedule;
  const when = (day, tail = '') => {
    const p = dayParts(day);
    return html`${fmtMD(day)}<small> ${p ? `${p.wd}요일` : ''}${tail}</small>`;
  };
  const time = /T(\d{2}:\d{2})/.exec(t.examAt);
  return html`<section class="card" aria-labelledby="h-before">
    <h2 id="h-before">공부 일정</h2>
    <ul class="kv" style="margin-top:6px">
      <li>공부 시작<b>${when(s.studyStart)}</b></li>
      <li>새 카드 마감<b>${when(s.intakeEnd)}</b></li>
      <li>전체 한 바퀴<b>${when(s.sweep)}</b></li>
      <li>최종 점검<b>${when(s.finalCheck)}</b></li>
      <li>시험<b>${when(s.examDay, time ? ` ${time[1]}` : '')}</b></li>
    </ul>
    <p class="desc">아직은 정해진 할 일이 없어요. 미리 풀면 그 카드만 복습이 먼저 시작돼요.</p>
  </section>`;
}

function backupNote(t) {
  const seen = t.counts.total - t.counts.new;
  if (seen < 20) return null;
  const at = lastBackupAt();
  if (!at) return '아직 백업한 적이 없어요.';
  const days = Math.floor((Date.now() - at) / DAY);
  return days >= 3 ? `마지막 백업이 ${days}일 전이에요.` : null;
}

function banners(t) {
  const out = [];
  const save = ctx.engine.saveStatus();
  if (ctx.store.volatile) {
    // 저장소를 쓸 수 없는 환경(store.status 'none')
    out.push(html`<div class="note warn" role="alert">${icon('warn')}<span>이 브라우저 설정에서는 기록이 저장되지 않아요. 창을 닫으면 사라져요.</span></div>`);
  } else if (!save.ok) {
    // 저장 공간이 가득 찬 채로 열린 경우('full')도 여기로 온다(엔진이 처음부터 quota로 알린다). 기록은 읽혀서 진도는 그대로 보인다.
    out.push(html`<div class="note err" role="alert">${icon('warn')}<span>${saveText(save)}</span></div>`);
  }
  if (ctx.engine.notices().clockBack) {
    out.push(html`<button class="note warn" type="button" data-act="clock">${icon('warn')}<span>기기 날짜가 마지막 기록보다 앞이에요. <b>기기 날짜에 맞추기</b></span>${icon('chev', 'chev')}</button>`);
  }
  if (!ctx.standalone) {
    out.push(html`<button class="note" type="button" data-act="a2hs">${icon('plus')}<span><b>홈 화면에 추가</b>하면 기록이 지워지지 않아요</span>${icon('chev', 'chev')}</button>`);
  }
  // 백업 알림은 사파리 탭에서도 띄운다(탭의 기록이 오히려 지워지기 쉽다).
  const text = backupNote(t);
  if (text) out.push(html`<button class="note" type="button" data-act="backup">${icon('share')}<span>${text} <b>백업하기</b></span>${icon('chev', 'chev')}</button>`);
  return out;
}

// 오늘의 주 학습은 엔진이 정한다(main.mode): 평소 '오늘 할 일', 시험 전날 '최종 점검', 시험 날 '워밍업'.
const MAIN_TITLE = { today: '오늘 할 일', final: '최종 점검', warmup: '워밍업' };

function todayFoot(t) {
  // 공부 시작 전에는 첫 버튼이 [미리 풀기]라 여기에는 두지 않는다.
  const more = t.main.mode === 'today' && t.phase !== 'before' && t.due.new === 0 && t.quota.canAdd > 0
    ? html`<button class="btn-text" type="button" data-act="addnew">새 카드 ${Math.min(5, t.quota.canAdd)}장 더</button>`
    : '';
  const text = t.main.remaining > 0
    ? html`약 <b>${t.main.estMinutes}분</b> 남음`
    : t.goalMet ? html`<b>오늘 할 일을 다 했어요</b>` : '오늘 예정된 카드가 없어요';
  return html`<div class="today-foot"><span>${text}</span>${more}</div>`;
}

function todayList(t) {
  if (t.main.mode === 'today') {
    return html`<li>복습<b class="num">${t.due.review}</b></li><li>새 카드<b class="num">${t.due.new}</b></li>${t.phase === 'sweep'
      ? html`<li>한 바퀴<b class="num">${t.due.sweep}</b></li>` : ''}<li>다시<b class="num">${t.due.relearn}</b></li>`;
  }
  return html`<li>남은 카드<b class="num">${Math.max(0, t.main.remaining - t.due.relearn)}</b></li><li>다시<b class="num">${t.due.relearn}</b></li><li>전체<b class="num">${t.main.total}</b></li>`;
}

function startArea(t) {
  if (t.mock) {
    return t.mock.phase === 'grade'
      ? html`<button class="cta" type="button" data-act="mock">${t.mock.label} 채점 이어서 하기</button>`
      : html`<button class="cta" type="button" data-act="mock">${t.mock.label} 이어서 풀기<small>${t.mock.remainingMs > 0 ? `${Math.ceil(t.mock.remainingMs / 60000)}분 남음` : '시간이 끝났어요'}</small></button>`;
  }
  if (t.session) {
    const name = MODE_LABEL[t.session.mode];
    return html`<div class="resume-alt"><button class="btn-text muted" type="button" data-act="discard">이 세션은 그만두고 새로 시작</button></div>
      <button class="cta" type="button" data-act="resume">${name ? `${name} ` : ''}이어서 풀기<small>${t.session.done} / ${t.session.total}</small></button>`;
  }
  const opt = t.sizes.find((s) => s.size === size);
  const cta = opt && opt.count > 0
    ? html`<button class="cta" type="button" data-act="start">${opt.count}장 시작<small>약 ${opt.minutes}분</small></button>`
    // 오늘 할 일을 마쳤거나 공부 시작 전이어도 막지 않는다. 시작 전에 푼 것도 실제 학습으로 친다.
    : t.phase === 'before'
      ? html`<button class="cta" type="button" data-act="more">미리 풀기<small>핵심 카드부터</small></button>`
      : html`<button class="cta" type="button" data-act="more">더 풀기<small>안 푼 · 자주 틀린 카드부터</small></button>`;
  // 모의고사는 권하기만 한다. 첫 버튼은 늘 카드 풀기다.
  const m = t.mockToday;
  const alt = m && !m.done ? html`<button class="btn-text" type="button" data-act="mock" data-variant="${m.variant}">오늘 볼 만한 모의고사: ${m.label}</button>` : '';
  return html`${alt ? html`<div class="resume-alt">${alt}</div>` : ''}
    <div class="seg seg-count" role="radiogroup" aria-label="한 번에 공부할 시간" style="--n:4;--i:${SIZES.indexOf(size)}">
      <span class="seg-thumb"></span>
      ${SIZES.map((n) => html`<button type="button" role="radio" aria-checked="${String(n === size)}" data-size="${n}">${sizeText(n)}</button>`)}
    </div>${cta}`;
}

export function render({ animate = false } = {}) {
  const e = ctx.engine;
  const t = e.today();
  size = SIZES.includes(t.lastSize) ? t.lastSize : 30;
  const all = t.main.total;
  const done = Math.max(0, all - t.main.remaining);
  const v = all ? Math.round((done / all) * 100) : 0;
  const c = t.counts;
  const inReview = c.box1 + c.box2 + c.box3 + c.box4;
  const cells = e.list().map((r) => CELL[r.status] || '');
  const from = animate && last ? last : null;

  $('#home-body').innerHTML = html`
    <header class="home-head">
      <h1 class="home-title">${title(t)}</h1>
      <p class="home-sub">${fmtExam(t.examAt)} · ${EXAM.examName}</p>
      <p class="home-guide">${guideText(t)}${t.restDay ? ' · 오늘은 쉬는 날' : ''}</p>
    </header>
    ${banners(t)}
    ${beforeCard(t)}
    <section class="card" aria-labelledby="h-today">
      <div class="row-between">
        <h2 id="h-today">${MAIN_TITLE[t.main.mode] || '오늘 할 일'}</h2>
        <p class="today-count"><b class="num" id="today-done">${done}</b>/ ${all}장</p>
      </div>
      <div class="bar" role="img" aria-label="${all}장 중 ${done}장 함"><i id="today-bar" style="--v:${from ? from.v : v}%"></i></div>
      <ul class="today-list" style="--n:${t.phase === 'sweep' && t.main.mode === 'today' ? 4 : 3}">${todayList(t)}</ul>
      ${todayFoot(t)}
    </section>
    <section class="card" aria-labelledby="h-map">
      <div class="row-between">
        <h2 id="h-map">전체 ${c.total}장</h2>
        <button class="link" type="button" data-act="plate">번호판 보기${icon('chev')}</button>
      </div>
      <div class="grid" id="map" role="img" aria-label="카드별 상태. 숙달 ${c.mastered}, 복습 중 ${inReview}, 오늘 다시 ${c.learning}, 새 카드 ${c.new}">${cells.map((k) => html`<i class="${k}"></i>`)}</div>
      <ul class="legend">
        <li class="k"><i></i>숙달 <b>${c.mastered}</b></li>
        <li class="l"><i></i>복습 중 <b>${inReview}</b></li>
        <li class="m"><i></i>오늘 다시 <b>${c.learning}</b></li>
        <li><i></i>새 카드 <b>${c.new}</b></li>
      </ul>
    </section>
    ${extraRows(t)}`;
  $('#home-start').innerHTML = startArea(t);
  haptic($('#home-start .cta'));

  if (from) showChanges(from, cells, done, v);
  last = { cells, done, v };
}

// 모의고사로 가는 줄. 다음에 볼 것과 날짜를 알려 주기만 한다.
function extraRows(t) {
  let sub = '시간을 재고 종이에 풀어요';
  if (t.mock) sub = t.mock.phase === 'grade' ? '채점하는 중이에요' : '푸는 중이에요';
  else if (t.mockToday && !t.mockToday.done) sub = `오늘 볼 만한 것 · ${t.mockToday.label}`;
  else if (t.mockNext) sub = `다음 · ${fmtMD(t.mockNext.day)} ${t.mockNext.label}`;
  return html`<button class="rowcard pressable" type="button" data-act="mocktab">
    <span><b>모의고사</b><span>${sub}</span></span>${icon('chev', 'chev')}</button>`;
}

// 세션을 마치고 돌아왔을 때: 바뀐 지도 칸만 차례로 켜지고, 오늘 한 문항 수가 세어 올라가고, 막대가 자란다.
function showChanges(from, cells, done, v) {
  requestAnimationFrame(() => {
    const bar = $('#today-bar');
    if (bar) bar.style.setProperty('--v', `${v}%`);
  });
  if (reduced()) return;
  countTo($('#today-done'), from.done, done);
  const nodes = $$('#map i');
  const s = spring('bouncy');
  let k = 0;
  cells.forEach((cls, i) => {
    if (cls === from.cells[i] || !nodes[i]) return;
    anim(nodes[i], [{ transform: 'scale(.6)', opacity: 0.3 }, { transform: 'scale(1)', opacity: 1 }], {
      ...s, delay: 240 + Math.min(k++, 45) * 30, fill: 'backwards',
    });
  });
}

function pickSize(n) {
  size = n;
  ctx.engine.settings.set({ sessionSize: n });
  const t = ctx.engine.today();
  $('#home-start').innerHTML = startArea(t);
  haptic($('#home-start .cta'));
}

function onClick(e) {
  const b = e.target.closest('[data-act],[data-size]');
  if (!b || b.getAttribute('aria-disabled') === 'true') return;
  if (b.dataset.size) return pickSize(+b.dataset.size);
  const eng = ctx.engine;
  switch (b.dataset.act) {
    case 'start': nav.startSession({ mode: ctx.engine.today().main.mode, size }); break;
    case 'more': nav.startSession({ mode: 'more', size }); break;
    case 'resume': nav.resumeSession(); break;
    case 'discard': eng.discardSession(); render(); break;
    case 'plate': nav.tab('browse', { view: 'plate' }); break;
    case 'mock': nav.openMock({ variant: b.dataset.variant || null }); break;
    case 'mocktab': nav.tab('exam'); break;
    case 'a2hs': nav.a2hsSheet(); break;
    case 'backup': nav.tab('prefs', { open: 'export' }); break;
    case 'clock': eng.resyncClock(); render(); toast('기기 날짜에 맞췄어요.'); break;
    case 'addnew': {
      const before = eng.today().phase === 'before';
      const r = eng.addNew(5);
      if (r.ok) toast(before ? `새 카드 ${r.added}장을 미리 넣었어요. 푼 것은 공부 기록에 들어가요.` : `새 카드 ${r.added}장을 오늘 할 일에 더했어요.`);
      else toast(r.reason === 'cap' ? '오늘 넣을 수 있는 새 카드를 다 넣었어요.' : r.reason === 'too-late' ? '이제는 새 카드를 넣지 않아요.' : '남은 새 카드가 없어요.');
      render();
      break;
    }
    default:
  }
}
