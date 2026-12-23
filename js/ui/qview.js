// 카드 본문(문제 글 · 답 칸 · 채점표 · 해설)을 그린다. 문제 풀이 · 모의고사 채점 · 문항 상세가 같이 쓴다.
import { $, html, raw, icon, esc } from './dom.js';

// 코드 · 로그: 한 줄씩 나눠, 긴 줄이 바뀌어도 들여쓰기가 남고 어디서 새 줄이 시작하는지 보이게 한다.
const codeHTML = (text) =>
  text
    .split('\n')
    .map((line) => {
      const rest = line.trimStart();
      const n = Math.min(line.length - rest.length, 8);
      return `<span class="cl"${n ? ` style="--n:${n}"` : ''}>${esc(rest)}</span>`;
    })
    .join('');

// 문제 글: ``` 로 감싼 부분은 코드 상자로, 나머지는 문단으로. 빈칸 표시 (A) · ( A )는 굵게 보여 준다.
export function stemHTML(stem) {
  const parts = String(stem || '').split('```');
  return raw(
    parts
      .map((p, i) => {
        if (i % 2) return `<pre class="code" tabindex="0">${codeHTML(p.replace(/^[a-z]*\n/, '').replace(/\n+$/, ''))}</pre>`;
        const t = p.replace(/^\n+|\n+$/g, '');
        if (!t.trim()) return '';
        return `<p class="q-stem">${esc(t).replace(/\(\s?([A-Z]|[①-⑨])\s?\)/g, '<b class="blank">($1)</b>')}</p>`;
      })
      .join(''),
  );
}

export function roundsText(rounds) {
  if (!rounds || !rounds.length) return '';
  const all = rounds.map((r) => `${r.round}회 ${r.no}번`);
  return all.length > 3 ? `${all.slice(0, 3).join(' · ')} 외 ${all.length - 3}번` : all.join(' · ');
}

export function bodyHTML(card, { chips = [], showNo = true, meta = true } = {}) {
  return html`<div class="q-top-text">
      ${meta ? html`<div class="q-meta">${showNo ? html`<span class="q-no">${card.no}번</span>` : ''}<span class="chip type-${card.t}">${card.typeKo} ${card.points}점</span>${chips.map(
        (c) => html`<span class="chip ${c.cls || ''}">${c.text}</span>`,
      )}</div>` : ''}
      <div class="q-stems" lang="ko">${stemHTML(card.stem)}</div>
    </div>`;
}

// 답 칸. 자동 고침 · 첫 글자 대문자 · 맞춤법 검사를 끈다(약어와 명령어가 바뀌지 않게).
const FIELD = 'autocapitalize="none" autocorrect="off" spellcheck="false" autocomplete="off"';
export function inputHTML(card) {
  const out = [];
  if (card.slots) {
    const rows = Array.from({ length: card.slots }, (_, k) => {
      const label = card.cellsAny ? `${k + 1}` : card.labels[k] || '답';
      const last = k === card.slots - 1 && !card.ideaCount;
      return html`<label class="cell"><span class="cell-label">${label}</span>
        <input class="field cell-in${card.exact ? ' mono' : ''}" data-cell="${k}" type="text" enterkeyhint="${last ? 'done' : 'next'}" ${raw(FIELD)} aria-label="${label} 답"></label>`;
    });
    out.push(html`${card.cellsAny && card.slots > 1 ? html`<p class="in-note">순서는 상관없어요</p>` : ''}<div class="cells">${rows}</div>`);
  }
  if (card.ideaCount) {
    out.push(html`<label class="idea-in"><span class="in-note">핵심어 ${card.ideaCount}개를 적어요. 쉼표나 줄바꿈으로 나누면 돼요. 설명은 속으로 말해요.</span>
      <textarea class="field" data-ideas rows="3" ${raw(FIELD)} enterkeyhint="enter" aria-label="핵심어"></textarea></label>`);
  }
  return html`<div class="q-in">${out}</div>`;
}

const mark = (on) => html`<span class="ck-mark">${icon('check', 'ico-ok')}</span>`;

// 칸 하나의 채점 줄. 누르면 맞음 · 틀림이 바뀐다.
function cellRow(c, ro) {
  const sub = [];
  if (!ro) {
    const typed = c.given.trim();
    if (c.state === 'near' && !c.on) sub.push(html`<p class="ck-sub warn">비슷하지만 달라요. 오타였으면 아래에서 골라 주세요.</p>`);
    if (c.confused && !c.on) sub.push(html`<p class="ck-sub no"><b>${c.confused}</b>${/[가-힣]$/.test(c.confused) && (c.confused.charCodeAt(c.confused.length - 1) - 0xac00) % 28 === 0 ? '와' : '과'} 헷갈렸어요</p>`);
    if (typed && c.state !== 'ok') {
      sub.push(html`<div class="ck-fix" role="group" aria-label="채점 고치기">
        <button type="button" data-over="same" aria-pressed="${String(c.over === 'same')}">같은 뜻이에요</button>
        <button type="button" data-over="typo" aria-pressed="${String(c.over === 'typo')}">오타예요</button></div>`);
    }
  }
  const also = c.also.length && (ro || !c.on || c.state !== 'ok') ? html`<span class="ck-also">${c.also.join(' · ')}</span>` : '';
  const answer = c.answer || '정답과 달라요';
  return html`<li class="ck ${ro ? 'ro' : c.on ? 'on' : 'off'}" data-ck="cell" data-k="${c.k}">
    <button class="ck-main" type="button" ${ro ? raw('disabled') : ''} aria-pressed="${ro ? 'false' : String(!!c.on)}">
      ${ro ? '' : mark(c.on)}
      <span class="ck-text">${c.label ? html`<span class="ck-label">${c.label}</span>` : ''}<b class="ck-ans">${answer}</b>${also}
        ${!ro && c.given.trim() && !(c.state === 'ok' && c.on) ? html`<span class="ck-given">내 답 <span>${c.given}</span></span>` : ''}</span>
    </button>${sub}</li>`;
}

// 핵심어 한 줄: 앞의 동그라미는 핵심어를 썼는지, 오른쪽 [설명도 맞음]은 설명까지 했는지.
function ideaRow(x, ro) {
  return html`<li class="ck idea ${ro ? 'ro' : x.n ? 'on' : 'off'}" data-ck="idea" data-k="${x.k}">
    <button class="ck-main" type="button" ${ro ? raw('disabled') : ''} aria-pressed="${ro ? 'false' : String(!!x.n)}">
      ${ro ? '' : mark(x.n)}
      <span class="ck-text">${x.part ? html`<span class="ck-label">${x.part}</span>` : ''}<b class="ck-ans">${x.name}</b>${x.must ? html`<span class="must">필수</span>` : ''}
        ${x.desc ? html`<span class="ck-desc">${x.desc}</span>` : ''}</span>
    </button>
    ${!ro && x.desc ? html`<button class="ck-desc-on" type="button" data-desc aria-pressed="${String(!!x.d)}" aria-label="${x.name} 설명도 맞음">설명도<br>맞음</button>` : ''}</li>`;
}

// 채점표. ro = 읽기 전용(문항 상세)
export function sheetHTML(s, { ro = false, paper = false } = {}) {
  const out = [];
  if (s.cells.length) {
    out.push(html`<section class="sheetbox"><h2>${ro ? '정답' : s.cellsAny && paper ? `정답 · ${s.cellsAny}개를 쓰면 돼요` : '정답'}</h2>
      <ul class="cks">${s.cells.map((c) => cellRow(c, ro))}</ul>
      ${ro && s.cellsAny ? html`<p class="in-note">이 가운데 ${s.cellsAny}개를 순서 없이 쓰면 돼요</p>` : ''}
      ${!ro && !paper && s.others.length ? html`<p class="in-note">안 쓴 답: ${s.others.join(' · ')}</p>` : ''}</section>`);
  }
  if (s.ideas.length) {
    out.push(html`<section class="sheetbox"><h2>핵심어${s.ideasAny ? html`<small>${s.ideasAny}개를 쓰면 돼요</small>` : ''}</h2>
      ${!ro ? html`<p class="in-note">${paper ? '종이에 쓴 답과 견줘 맞게 쓴 것만 눌러요.' : '쓴 핵심어는 켜 뒀어요. 설명까지 속으로 말한 것은 오른쪽을 눌러요.'}</p>` : ''}
      <ul class="cks">${s.ideas.map((x) => ideaRow(x, ro))}</ul>
      ${!ro ? html`<button class="badrow" type="button" data-bad aria-pressed="${String(!!s.bad)}">${mark(s.bad)}<span>사실과 다른 말을 썼어요</span></button>` : ''}</section>`);
  }
  return html`${out}`;
}

// 해설 묶음: 모범답안 · 해설 · 외우는 법 · 주의 · 헷갈리는 카드 · 나온 회차
// doubt = '정답 의심' 표시가 켜져 있는가. null이면 그 버튼을 두지 않는다(모의고사 채점 화면. 결과에서 문항을 열면 누를 수 있다)
export function expHTML(s, card, { history = null, doubt = false } = {}) {
  const out = [];
  if (s.note) out.push(html`<p class="vline warn"><b>주의</b>${s.note}</p>`);
  if (s.model) out.push(html`<div class="exp"><h2>모범답안</h2><div class="exp-txt">${stemHTML(s.model)}</div></div>`);
  out.push(html`<div class="exp"><h2>해설</h2><p class="exp-txt">${s.why}</p>
    ${s.tip ? html`<p class="exp-tip"><b>외우는 법</b>${s.tip}</p>` : ''}
    <p class="exp-ref">${[card.unitKo, card.topic].filter(Boolean).join(' · ')}${card.rounds.length ? html`<br>기출 ${roundsText(card.rounds)}` : ''}</p></div>`);
  if (s.similar && s.similar.length) {
    out.push(html`<div class="simil"><h3>헷갈리는 카드</h3>${s.similar.map(
      (x) => html`<button class="row qrow" type="button" data-open="${x.qid}"><span class="qn">${x.no}</span><span class="qt">${x.stem}</span>${icon('chev', 'chev')}</button>`,
    )}</div>`);
  }
  if (history) out.push(html`<p class="q-hist">${history}</p>`);
  if (doubt !== null) out.push(html`<div class="q-tools"><button class="btn-text muted" type="button" data-doubt="${card.qid}" aria-pressed="${String(!!doubt)}">${doubt ? '정답 의심 표시함' : '정답이 의심돼요'}</button></div>`);
  return html`${out}`;
}

// 채점표에서 누른 것을 엔진에 보낼 모양으로 바꾼다. s = 지금 채점표(answerSheet)
export function patchOf(e, s) {
  if (e.target.closest('[data-bad]')) return { bad: !s.bad };
  const li = e.target.closest('[data-ck]');
  if (!li) return null;
  const k = +li.dataset.k;
  if (li.dataset.ck === 'idea') {
    const x = s.ideas.find((i) => i.k === k);
    if (e.target.closest('[data-desc]')) return { idea: k, desc: !x.d };
    return e.target.closest('.ck-main') ? { idea: k, name: !x.n } : null;
  }
  const c = s.cells.find((i) => i.k === k);
  const fix = e.target.closest('[data-over]');
  if (fix) return { cell: k, over: c.over === fix.dataset.over ? null : fix.dataset.over };
  if (!e.target.closest('.ck-main')) return null;
  // 동그라미를 누르면 맞음 · 틀림을 뒤집는다. 친 글이 있는데 맞음으로 바꾸면 오타로 본다(같은 뜻이면 따로 고른다).
  if (c.on) return { cell: k, over: c.state === 'ok' ? 'miss' : null };
  return { cell: k, over: c.state === 'ok' ? null : c.given.trim() ? 'typo' : 'know' };
}

// 본문 안에서 눌리는 것들: 헷갈리는 카드 열기, [정답이 의심돼요]
export function wireBody(host, { open, doubt }) {
  host.addEventListener('click', (e) => {
    const link = e.target.closest('[data-open]');
    if (link && open) {
      open(link.dataset.open);
      return;
    }
    const d = e.target.closest('[data-doubt]');
    if (d && doubt) {
      const on = doubt(d.dataset.doubt);
      d.setAttribute('aria-pressed', String(on));
      d.textContent = on ? '정답 의심 표시함' : '정답이 의심돼요';
    }
  });
}

export const scrollerOf = (host) => $('.q-scroll:not([data-old])', host);
