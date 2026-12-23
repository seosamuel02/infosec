// 채점: 친 답을 허용 답과 견주고, 칸 · 핵심어 판정을 점수로 바꾼다. DOM과 저장소에 닿지 않는 순수 함수만 둔다.
// 방식과 깐깐한 쪽으로 기우는 까닭은 11번 문서(공부법) 2.3 ~ 2.5에 있다.

import { EXAM } from '../exam.js';

const HIDDEN = /[\u200b-\u200d\u2060\ufeff]/g;
export const PASS_RATIO = 0.8; // 서술 · 실무는 배점의 80%부터 통과

// 견주기 전에 글자를 고른다. exact(명령어 · 경로 · 설정값)는 기호를 살리고 띄어쓰기만 하나로 줄인다.
export function norm(text, exact = false) {
  let s = String(text ?? '').normalize('NFKC').replace(HIDDEN, '').trim();
  // 아이폰 자판은 따옴표를 둥글게, 이어 친 '--'를 긴 줄표 하나로 바꾼다. 명령어 채점이 틀리지 않게 되돌린다.
  s = s.replace(/[‘’`´]/g, "'").replace(/[“”]/g, '"').replace(/[—―]/g, '--').replace(/[‐-–−]/g, '-').toLowerCase();
  if (exact) return s.replace(/\s+/g, ' ').replace(/\s*([=;{}(),])\s*/g, '$1').replace(/;$/, '');
  return s.replace(/[\s\-_./()[\]{}·・,;:'"!?~]/g, '');
}

const jamo = (s) => [...s.normalize('NFD')];
const hangul = (s) => /[가-힣]/.test(s);

function distance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[b.length];
}

// 한글 답이 자모 기준 20% 안쪽으로 다르면 오타인지 물어볼 만큼 비슷하다.
// 영문 · 숫자만인 답은 한 글자만 달라도 다른 말이다(last와 lastb, ARP와 RARP).
function looksLike(given, accept) {
  if (!hangul(given) || !hangul(accept)) return false;
  const a = jamo(given);
  const b = jamo(accept);
  return b.length >= 6 && distance(a, b) / b.length <= 0.2;
}

const flags = (s) => (String(s).normalize('NFKC').match(/(?:^|\s)-[A-Za-z](?![A-Za-z])/g) || []).map((x) => x.trim()).join(' ');

// → { state: 'ok' | 'near' | 'no' | 'blank', confused: 헷갈린 답 | null }
export function gradeText(given, cell, extra = []) {
  const exact = cell.exact === true;
  const g = norm(given, exact);
  if (!g) return { state: 'blank', confused: null };
  const accept = [cell.answer, ...cell.also, ...extra].map((x) => norm(x, exact)).filter(Boolean);
  // 'X(Y)'처럼 두 표기를 함께 쓴 답: 괄호 앞과 안을 따로 봐서 하나라도 맞고 다른 쪽이 엉뚱한 말이 아니면 맞음으로 본다.
  if (accept.includes(g)) {
    // 명령어의 한 글자 옵션은 대소문자가 다르면 다른 옵션이다(tcpdump -i 인터페이스 · -I 모니터 모드).
    const same = !exact || [cell.answer, ...cell.also, ...extra].some((x) => norm(x, true) === g && flags(x) === flags(given));
    return { state: same ? 'ok' : 'near', confused: null };
  }
  if (!exact) {
    const m = /^([^()]+)\(([^()]+)\)\s*$/.exec(String(given ?? '').normalize('NFKC').trim());
    if (m && accept.includes(norm(m[1])) && accept.includes(norm(m[2]))) return { state: 'ok', confused: null };
  }
  const wrong = cell.confuse.find((x) => norm(x, exact) === g);
  if (wrong) return { state: 'no', confused: wrong };
  if (!exact && accept.some((x) => looksLike(g, x))) return { state: 'near', confused: null };
  return { state: 'no', confused: null };
}

export const slotsOf = (q) => (q.cells.length ? q.cellsAny || q.cells.length : 0);
export const ideasOf = (q) => (q.ideas.length ? q.ideasAny || q.ideas.length : 0);

// 핵심어: 쓴 글 안에 이름이나 다른 표기가 들어 있으면 쓴 것으로 본다. 설명은 자동으로 켜지 않는다.
//   영문 · 숫자만인 이름은 낱말이 따로 있을 때만 센다('hash' 안의 AH, 'PASS_MIN_LEN' 안의 minlen을 쓴 것으로 보지 않게).
function wrote(plain, form) {
  const t = norm(plain);
  const n = norm(form);
  if (!t || !n) return false;
  if (/^[\x20-\x7e]+$/.test(form)) {
    const words = form.toLowerCase().match(/[a-z0-9]+/g);
    if (!words) return t.includes(n);
    return new RegExp(`(?<![a-z0-9_])${words.join('[^a-z0-9가-힣]*')}(?![a-z0-9_])`).test(plain);
  }
  return n.length >= 2 ? t.includes(n) : t === n;
}

// 다른 핵심어의 더 긴 표기 속에 든 말은 쓴 것으로 보지 않게 먼저 가린다('비지속형 XSS' 속의 '지속형 XSS', '실시간 차단이 어려움' 속의 '실시간 차단').
// 글자 사이의 빈칸과 기호는 건너뛰되, 쉼표와 줄바꿈은 다음 핵심어로 넘어간 것이라 건너지 않는다.
const GAP = '[^a-z0-9가-힣,;\\n]*';
const escapeRe = (ch) => ch.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&');
function hideLonger(plain, form, others) {
  const n = norm(form);
  return others
    .filter((r) => r.length > n.length && r.includes(n))
    .reduce((s, r) => s.replace(new RegExp([...r].map(escapeRe).join(GAP), 'g'), ' | '), plain);
}

// 쓴 글 → 핵심어마다 썼는지. alias의 i0, i1 …은 '같은 뜻'으로 등록한 표기
function ideasIn(q, text, alias) {
  // 곱하기는 ×, *, 띄어 쓴 x를 모두 같은 것으로 본다(폰 자판에서는 'SLE x ARO'로 치기 쉽다).
  const times = (s) => s.replace(/[×✕]/g, '*').replace(/(?<=[a-z0-9가-힣)])\s+x\s+(?=[a-z0-9가-힣(])/gi, '*');
  const plain = times(text.normalize('NFKC').replace(HIDDEN, '').toLowerCase());
  const forms = q.ideas.map((x, k) => [x.name, ...x.also, ...(alias[`i${k}`] || [])].map(times));
  const formula = forms.map((own) => own.some((f) => /[*÷]/.test(f))); // 계산식은 가리지 않는다: 'SLE × ARO'를 썼으면 ARO도 쓴 것이다
  return forms.map((own, k) => {
    const others = forms.flatMap((f, m) => (m === k || formula[m] ? [] : f)).map((f) => norm(f)).sort((a, b) => b.length - a.length);
    return own.some((f) => wrote(hideLonger(plain, f, others), f));
  });
}

// 친 답 → 판정표. input: { c: ['칸 1', …], i: '핵심어 글' }, alias: 이 카드에 등록한 '같은 뜻' 표기 { c0: […], cx: […], i1: […] }
//   c[k] = { s: 자동 판정, g: 친 글, m: 맞은 칸 번호 | null, o: 사람이 고친 판정 | null }
//   i[k] = { n: 핵심어를 썼다, d: 설명도 썼다 }
export function judgeInput(q, input = {}, alias = {}) {
  const given = Array.from({ length: slotsOf(q) }, (_, k) => String((input.c || [])[k] ?? '').slice(0, 200));
  let c;
  if (!q.cellsAny) {
    c = given.map((g, k) => {
      const r = gradeText(g, q.cells[k], alias[`c${k}`]);
      return { s: r.state, g, m: k, w: r.confused, o: null };
    });
  } else {
    // 순서 없이 쓰는 칸: 아직 안 쓴 답 가운데 맞는 것에 하나씩 짝짓는다. 같은 답을 두 번 쓰면 두 번째는 틀림이다.
    const used = new Set();
    c = given.map((g) => {
      let near = null;
      let confused = null;
      for (let k = 0; k < q.cells.length; k++) {
        if (used.has(k)) continue;
        const r = gradeText(g, q.cells[k]);
        if (r.state === 'blank') return { s: 'blank', g, m: null, w: null, o: null };
        if (r.state === 'ok') {
          used.add(k);
          return { s: 'ok', g, m: k, w: null, o: null };
        }
        if (r.state === 'near' && near == null) near = k;
        if (r.confused) confused = r.confused;
      }
      if ((alias.cx || []).some((x) => norm(x) === norm(g))) return { s: 'ok', g, m: null, w: null, o: null };
      return { s: near == null ? 'no' : 'near', g, m: near, w: confused, o: null };
    });
  }
  const text = String(input.i ?? '').slice(0, 1500);
  const i = ideasIn(q, text, alias).map((on) => ({ n: on ? 1 : 0, d: 0 }));
  return { c, i, t: text, bad: 0 };
}

// 칸 하나가 지금 맞음으로 되어 있는가. o: 'same' 같은 뜻 · 'typo' 오타 · 'know' 안 쓰고 떠올렸다 · 'miss' 틀림으로 고침
export const cellOn = (x) => (x.o ? x.o !== 'miss' : x.s === 'ok');

// 판정표 → 점수와 통과 여부
export function scoreOf(q, j) {
  const max = q.points;
  const mixed = q.cells.length > 0 && q.ideas.length > 0;
  const wi = mixed ? 2 : 1; // 칸과 설명이 섞인 문항에서는 핵심어 하나를 칸 두 개로 친다
  const nc = slotsOf(q);
  const ni = ideasOf(q);
  const cells = Math.min(nc, j.c.filter(cellOn).length);
  const each = q.ideas.map((x, k) => (x.desc ? (j.i[k].n ? 0.5 : 0) + (j.i[k].n && j.i[k].d ? 0.5 : 0) : j.i[k].n ? 1 : 0));
  const ideas = each.sort((a, b) => b - a).slice(0, ni).reduce((a, b) => a + b, 0);
  const total = nc + ni * wi;
  const ratio = total ? (cells + ideas * wi) / total : 0;
  const must = q.ideas.every((x, k) => !x.must || j.i[k].n);
  const pass = q.t === 's' ? cells === nc : ratio >= PASS_RATIO - 1e-9 && must && !j.bad;
  return { got: Math.round(ratio * max * 2) / 2, max, ratio, pass, typo: j.c.some((x) => x.o === 'typo') };
}

const LEAD = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
// 힌트: 한글은 첫소리만, 영문 · 숫자는 첫 글자만 남긴다. 기호는 그대로 둔다.
export function hintOf(text) {
  let first = true;
  return [...String(text)]
    .map((ch) => {
      const code = ch.charCodeAt(0) - 0xac00;
      if (code >= 0 && code < 11172) return LEAD[Math.floor(code / 588)];
      if (/[A-Za-z0-9]/.test(ch)) {
        const out = first ? ch : '·';
        first = false;
        return out;
      }
      if (/\s/.test(ch)) first = true;
      return ch;
    })
    .join('');
}

export const POINTS = EXAM.points;
