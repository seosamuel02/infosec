// 화면 자판이 올라왔을 때 앱을 보이는 자리에 맞춘다. iOS는 자판이 떠도 화면 높이(dvh)가 그대로라 아래 버튼이 자판에 가린다.
// visualViewport로 보이는 높이를 재서 앱 높이를 줄이고, 치고 있는 칸이 보이게 안쪽만 스크롤한다.
import { root } from './dom.js';

const OPEN_AT = 120; // 이보다 많이 줄면 자판이 올라온 것으로 본다(주소 막대가 접히는 정도는 무시)
let full = 0;

function fit() {
  const vv = window.visualViewport;
  if (!vv) return;
  const typing = document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName);
  if (!typing) full = Math.max(window.innerHeight, vv.height);
  else full = Math.max(full, window.innerHeight);
  const open = typing && vv.scale <= 1.01 && full - vv.height > OPEN_AT;
  root.classList.toggle('kb', open);
  if (!open) {
    root.style.removeProperty('--vvh');
    root.style.removeProperty('--vvt');
    return;
  }
  root.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
  root.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
  requestAnimationFrame(() => reach(document.activeElement));
}

// 치고 있는 칸을 안쪽 스크롤 영역에서 보이는 곳으로 옮긴다(문서 전체는 움직이지 않는다).
export function reach(el) {
  const box = el && el.closest && el.closest('.scroll, .sheet-body');
  if (!box) return;
  const a = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  if (a.top < b.top + 8) box.scrollTop -= b.top + 8 - a.top;
  else if (a.bottom > b.bottom - 12) box.scrollTop += Math.min(a.bottom - b.bottom + 12, a.top - b.top - 8);
}

export function initKeyboard() {
  const vv = window.visualViewport;
  if (!vv) return;
  full = window.innerHeight;
  vv.addEventListener('resize', fit);
  vv.addEventListener('scroll', fit);
  document.addEventListener('focusin', () => setTimeout(fit, 60));
  document.addEventListener('focusout', () => setTimeout(fit, 60));
}
