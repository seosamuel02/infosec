// 모의고사 결과: 총점과 합격선 · 목표선, 유형별 점수, 걸린 시간, 틀린 문항
import { html, icon, fmtMD } from './dom.js';
import { TYPE_NAME, EXAM } from '../exam.js';

export const num = (n) => String(n).replace(/\.0$/, '');

// 걸린 시간: 1시간 12분, 16분
export function spanText(ms) {
  if (ms == null) return '적지 않음';
  const m = Math.round(ms / 60000);
  if (m < 60) return `${m}분`;
  return m % 60 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${m / 60}시간`;
}

const row = (x) => html`<button class="row qrow" type="button" data-open="${x.qid}">
  <span class="qn">${x.index + 1}</span><span class="qt">${x.stem}</span>
  <span class="qs"><b class="num">${num(x.got)}/${x.max}</b><span>${TYPE_NAME[x.t]}</span></span>${icon('chev', 'chev')}</button>`;

export function drawResult(el, r) {
  const level = r.pct >= r.targetPct ? 'ok' : r.pct >= r.passPct ? '' : 'no';
  const verdict = level === 'ok' ? `목표 ${r.targetPct}점을 넘었어요.` : level === '' ? `합격선은 넘었지만 목표 ${r.targetPct}점에는 못 미쳐요.` : `합격선 ${r.passPct}점에 못 미쳐요.`;
  const wrong = r.items.filter((x) => !x.ok);
  const types = ['s', 'e', 'c'].filter((t) => r.byType[t]);
  el.innerHTML = html`
    <div class="scroll"><div class="res-scroll fill">
      <h1 class="res-title">${r.label} 결과<small>${fmtMD(r.day)}${r.max !== 100 ? ` · ${num(r.max)}점 만점을 100점으로 바꾼 값` : ''}</small></h1>
      <section class="card" aria-labelledby="h-score">
        <h2 id="h-score" class="sr">점수</h2>
        <p class="big">${num(r.pct)}<small>점${r.max !== 100 ? ` (${num(r.got)} / ${num(r.max)})` : ''}</small></p>
        <div class="mk-scale ${level}" role="img" aria-label="점수 ${r.pct}점, 합격선 ${r.passPct}점, 목표 ${r.targetPct}점">
          <div class="bar"><i style="--v:${Math.min(100, r.pct)}%"></i></div>
          <s style="left:${r.passPct}%" data-l="합격 ${r.passPct}"></s><s style="left:${r.targetPct}%" data-l="목표 ${r.targetPct}"></s>
        </div>
        <p class="desc"><b>${verdict}</b> 스스로 채점한 점수는 실제와 10점쯤 어긋날 수 있어요.</p>
      </section>
      <section class="card" aria-labelledby="h-type">
        <h2 id="h-type">유형별</h2>
        <ul class="kv" style="margin-top:6px">${types.map((t) => html`<li>${TYPE_NAME[t]}<b>${num(r.byType[t].got)}<small> / ${num(r.byType[t].max)}점</small></b></li>`)}
          ${r.outside ? '' : html`<li>푸는 데 걸린 시간<b>${spanText(r.durationMs)}<small> / ${spanText(r.limitMs)}</small></b></li>`}</ul>
        ${r.over ? html`<p class="desc">제한 시간을 넘겨서 풀었어요.</p>` : ''}
      </section>
      ${r.added ? html`<div class="note" role="status">${icon('info')}<span>틀린 문항 ${r.added}개를 새 카드로 넣었어요. 다음 공부 때 맨 앞에 나와요.</span></div>` : ''}
      ${r.items.length ? (wrong.length ? html`<p class="group-title">점수를 잃은 문항 ${wrong.length}개</p><div class="group">${wrong.map(row)}</div>` : html`<p class="group-note">점수를 크게 잃은 문항이 없어요.</p>`) : ''}
    </div></div>
    <div class="foot"><button class="cta" type="button" data-act="done">닫기</button></div>`;
}

export const maxOf = (t) => EXAM.points[t] * EXAM.counts[t];
