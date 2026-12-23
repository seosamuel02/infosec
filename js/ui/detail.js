// 문항 상세: 문제와 답, 해설을 한 화면에 보여 주는 읽기 전용 화면
import { $, html, icon, fmtMD } from './dom.js';
import { ctx, nav } from './ctx.js';
import { bodyHTML, sheetHTML, expHTML, wireBody } from './qview.js';
import { anim, reduced } from './motion.js';

let ids = [];
let at = 0;

function history(q) {
  if (!q.seen) return '아직 풀지 않은 카드예요.';
  const parts = [`푼 횟수 ${q.seen}`, `틀림 ${q.wrong}`];
  if (q.hints) parts.push(`힌트 ${q.hints}`);
  if (q.dueDay) parts.push(`다음 복습 ${fmtMD(q.dueDay)}`);
  return parts.join(' · ');
}

// 최근에 쓴 답 세 개. 같은 실수를 되풀이하는지 보려고 둔다.
function recent(q) {
  const list = q.attempts.filter((a) => a.given).slice(-3).reverse();
  if (!list.length) return '';
  return html`<div class="exp"><h2>내가 쓴 답</h2><ul class="mine">${list.map(
    (a) => html`<li><span class="num">${fmtMD(a.day)}</span><span>${a.given}</span><b class="num ${a.correct ? 'ok' : 'no'}">${a.got ?? ''}/${a.max}</b></li>`,
  )}</ul>${q.alias.length ? html`<p class="exp-ref">같은 뜻으로 등록한 답: ${q.alias.join(' · ')}</p>` : ''}</div>`;
}

function draw(fade) {
  const q = ctx.engine.question(ids[at]);
  const sc = $('#d-scroll');
  if (!q) {
    sc.innerHTML = html`<p class="empty">카드를 찾지 못했어요.</p>`;
    return;
  }
  const chips = [{ text: q.statusLabel, cls: q.status === 'relearn' ? 'warn' : q.status === 'mastered' ? 'ok' : '' }];
  if (q.leech) chips.push({ text: '자주 틀림', cls: 'no' });
  $('#d-title').innerHTML = html`<b>${q.no}번</b>${ids.length > 1 ? html` <small>${at + 1} / ${ids.length}</small>` : ''}`;
  $('#d-star').setAttribute('aria-pressed', String(!!q.starred));
  sc.innerHTML = html`<div class="q-body is-judged" lang="ko">${bodyHTML(q, { chips, showNo: false })}
    <div class="q-sheet">${sheetHTML(q, { ro: true })}</div>
    <section class="q-exp" aria-label="해설">${recent(q)}${expHTML(q, q, { history: history(q), doubt: q.doubt })}</section></div>`;
  sc.scrollTop = 0;
  const foot = $('#s-detail .foot');
  $('[data-act="prev"]', foot).setAttribute('aria-disabled', String(at <= 0));
  $('[data-act="next"]', foot).setAttribute('aria-disabled', String(at >= ids.length - 1));
  if (fade && !reduced()) anim(sc, [{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
}

export function open(qid, list) {
  const key = String(qid);
  ids = (list && list.length ? list : [qid]).map(String);
  at = ids.indexOf(key);
  if (at < 0) {
    ids = [key];
    at = 0;
  }
  const el = $('#s-detail');
  const already = !el.hidden;
  draw(already);
  if (!already) nav.openCover(el);
}

export function init() {
  const el = $('#s-detail');
  el.innerHTML = html`
    <div class="q-head"><header class="q-top d-top">
      <p class="q-count num" id="d-title"></p>
      <button class="icon-btn pressable" id="d-star" type="button" aria-label="별표" aria-pressed="false"><span>${icon('star')}</span></button>
    </header></div>
    <div class="scroll" id="d-scroll"></div>
    <footer class="foot bar-3">
      <button class="cta alt" type="button" data-act="prev">이전</button>
      <button class="cta" type="button" data-act="close">닫기</button>
      <button class="cta alt" type="button" data-act="next">다음</button>
    </footer>`;
  $('#d-star').addEventListener('click', () => {
    $('#d-star').setAttribute('aria-pressed', String(ctx.engine.toggleStar(ids[at])));
  });
  $('.foot', el).addEventListener('click', (e) => {
    const b = e.target.closest('[data-act]');
    if (!b || b.getAttribute('aria-disabled') === 'true') return;
    if (b.dataset.act === 'close') nav.closeCover();
    else {
      at += b.dataset.act === 'next' ? 1 : -1;
      draw(true);
    }
  });
  wireBody($('#d-scroll'), {
    open: (qid) => {
      const q = ctx.engine.question(ids[at]);
      open(qid, q ? [ids[at], ...q.similar.map((s) => s.qid)] : [qid]);
    },
    doubt: (qid) => ctx.engine.flagDoubt(qid),
  });
}
