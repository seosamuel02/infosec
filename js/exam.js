// 시험별 값을 한곳에 모았다. 엔진(js/engine/)과 화면(js/ui/)은 이 파일에서 읽고, 같은 값을 따로 적어 두지 않는다.
// 시험 시각이 정해지면 examAt만 고친다. 이미 쓰던 기기의 기록도 이 값을 따른다(설정에서 시험 일시를 직접 바꾼 기기만 그 값을 쓴다).
// 날짜는 'YYYY-MM-DD'(학습일, 새벽 4시에 바뀐다), 시각은 기기 현지 시각이다.

export const EXAM = Object.freeze({
  // ── 앱 ──
  appName: '정보보안 실기', // 홈 화면 아이콘 이름 · 창 제목
  appId: 'isec-memo', // 기록 · 백업 안의 앱 표시. 다른 앱의 기록을 가려낸다
  prefix: 'isec', // 저장 머리말: localStorage 'isec.*', 캐시 'isec-*', 내보내는 파일 'isec-*'
  backupPrefix: 'ISECZ1:', // 압축 백업 글의 머리
  dataMagic: 'ISEC1', // data.enc 파일의 첫 5바이트

  // ── 시험 ──
  examName: '정보보안기사 실기',
  examAt: '2027-04-10T09:30', // 2027년 1회. 날짜는 공고로 확정, 시각은 2026년과 같다고 보고 둔다(3월 안내문에서 확인)
  examMinutes: 180,
  passPct: 60, // 합격선
  targetPct: 70, // 모의고사 목표선(자기 채점은 실제와 10점쯤 어긋난다)
  points: Object.freeze({ s: 3, e: 12, c: 16 }), // 단답 · 서술 · 실무 한 문항의 배점
  counts: Object.freeze({ s: 12, e: 4, c: 1 }), // 채점하는 문항 수(실무는 두 문항 가운데 하나를 골라 쓴다)

  // ── 일정 ──
  // 엔진은 아래 날짜를 시험일과의 차이(D-n)로 바꿔 쓴다. 설정에서 시험 날짜를 옮기면 같은 D-n으로 따라 옮겨 가고, 공부 시작일만 그대로 둔다.
  studyStart: '2027-01-01', // 공부 시작일. 이날 전에는 새 카드를 넣지 않는다(미리 풀기는 할 수 있다)
  busyFrom: '2027-03-01', // 이날부터 하루 공부 시간을 두 배로 본다(1~2월 30분, 3월부터 1시간. 사용자 결정 12-23)
  intakeEnd: '2027-03-21', // 새 카드 마감(D-20). 뒤에 온 카드도 세 번은 복습하고 한 바퀴에서 다시 본다
  sweepStart: '2027-03-25', // 전체 한 바퀴 시작(D-16). 시험 이틀 전까지 숙달한 카드도 모두 한 번씩 본다(모의고사 날은 뺀다)
  finalCheck: '2027-04-09', // 최종 점검(D-1)

  // ── 모의고사 ── id는 문제 데이터의 세트(meta.sets) · 엔진이 만드는 것('half') · 밖에서 푸는 것('r33')
  mocks: Object.freeze([
    { id: 'r32', day: '2027-01-02' },
    { id: 'half', day: '2027-02-27' },
    { id: 'r33', day: '2027-03-13' },
    { id: 'm1', day: '2027-03-27' },
    { id: 'm2', day: '2027-04-03' },
  ]),
  // 본문을 앱에 넣을 수 없어 그 사이트에서 직접 풀고 점수만 적는 회차
  outside: Object.freeze({
    r33: { label: '33회 (2026년 4회)', url: 'https://gichulkok.com/jeongbo-boan-gisa-silgi/2026-4', site: '기출콕' },
  }),

  // ── 같은 출처(같은 GitHub Pages 주소)를 쓰는 다른 앱 ──
  // 그 앱의 기록 · 키 · 캐시는 읽지도 지우지도 덮지도 않는다. 그 앱의 백업을 가져오기에 넣으면 알아듣게 거절한다.
  siblings: Object.freeze([
    Object.freeze({ appName: 'CCSA 암기', appId: 'ccsa-memo', backupPrefix: 'CCSAZ1:' }),
    Object.freeze({ appName: 'CCSE 암기', appId: 'ccse-memo', backupPrefix: 'CCSEZ1:' }),
  ]),
});

export const TYPE_NAME = Object.freeze({ s: '단답', e: '서술', c: '실무' });

// 이 앱의 localStorage · sessionStorage 키. storageKey('state') → 'isec.state'
export const storageKey = (name) => `${EXAM.prefix}.${name}`;
