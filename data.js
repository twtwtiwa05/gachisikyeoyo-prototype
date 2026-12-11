'use strict';
/* 같이시켜요 클릭 프로토타입 · 목업 데이터
 * 가게·사람·계좌·장소는 모두 예시다 (CLAUDE.md: 실제 가게명·실명·실제 계좌 금지).
 * 규칙·숫자의 정본은 harness/PRODUCT.md. */

const MIN = 60; // 초
const at = (h, m) => (h * 60 + m) * MIN;

const DEMO_START = at(20, 52);  // 데모 시작 시각 (평일 저녁 모집 시간, PRODUCT 운영 범위)
const PAY_WINDOW = 5 * MIN;     // PRODUCT: 마감 후 5분 안에 송금
const DIFF_WINDOW = 5 * MIN;    // 이탈 재계산 후 차액도 5분 안에 (12/11 결정안)
const ORDER_WINDOW = 10 * MIN;  // 방장은 모두 확인된 뒤 10분 안에 주문 화면을 올린다 (12/11 결정안)
const PICKUP_WINDOW = 10 * MIN; // 도착 후 10분 안에 수령, 지나면 '수령 지연' 기록 (12/11 결정안)
const REFUND_WINDOW = 10 * MIN; // 주문 지연·인원 부족 취소 때 환불 기한 (12/11 결정안)
const NOSHOW_MIN = 30;          // 도착 후 30분까지 안 찾아가면 노쇼 기록 (12/11 결정안)
const ETA_MIN = 40;             // 도착 예정 시간 (예시)
const MAX_QTY = 9;
const MAX_PEOPLE_LIMIT = 6;     // 모집 열기 화면의 최대 인원 상한 (화면용)

const PEOPLE = {
  A: '참여자A', B: '방장B', C: '참여자C', D: '참여자D',
  E: '방장E', F: '방장F', G: '방장G', H: '참여자H', I: '참여자I',
};
const ME_BY_VIEW = { participant: 'A', host: 'B' };
const SIMULATED = ['C', 'D', 'H', 'I']; // 데모에서 자동으로 움직이는 사람

/* 인증·신뢰 정보 (모두 예시). via = 학생 인증 방법, hostOk = 방장 인증(학생증 + 계좌 예금주 확인),
 * joined·hosted = 완료 횟수, unordered = 방장 미주문, late = 송금 지연, noshow = 수령 지연, holder = 예금주(가림) */
const profile = (via, hostOk, joined, hosted, late, noshow, holder) => ({
  via, hostOk, joined, hosted, unordered: 0, late, noshow, holder, since: '2026.11',
});
const PROFILES = {
  A: profile('mail', false, 3, 0, 0, 0, '이*서'),
  B: profile('card', true, 12, 7, 0, 0, '박*현'),
  C: profile('mail', false, 5, 0, 0, 0, '최*우'),
  D: profile('mail', false, 2, 0, 1, 0, '정*민'),
  E: profile('card', true, 6, 4, 0, 0, '김*연'),
  F: profile('card', true, 15, 9, 0, 0, '한*솔'),
  G: profile('card', true, 4, 2, 0, 0, '윤*아'),
  H: profile('mail', false, 1, 0, 0, 0, '오*진'),
  I: profile('mail', false, 7, 0, 0, 0, '강*호'),
};
const MAIL_DOMAIN = 'gachon.ac.kr';
const DORMS = [
  { name: '제2학생생활관', open: true, note: '시범 운영 중' },
  { name: '제1학생생활관', open: false, note: '준비 중' },
  { name: '제3학생생활관', open: false, note: '준비 중' },
];

const ACCOUNT = '예시은행 000-00-000000';
const PICKUPS = ['제2학생생활관 1층 로비(예시)', '제2학생생활관 정문 앞(예시)'];
const SHELF = '1층 로비 택배 선반(예시)';
const HOT_CODE = '같이시켜요HOT';

const item = (id, name, price) => ({ id, name, price });

const STORES = {
  chicken: {
    name: 'OO치킨(예시)', kind: '치킨', art: 'chicken', fee: 4000, minOrder: 15000,
    menu: [item('fried', '후라이드', 20000), item('yang', '양념치킨', 21000), item('half', '반반치킨', 21000),
      item('cola', '콜라 1.25L', 2500), item('cheese', '치즈볼 5개', 4000)],
  },
  pizza: {
    name: 'OO피자(예시)', kind: '피자', art: 'pizza', fee: 3000, minOrder: 16000,
    menu: [item('pep', '페퍼로니 L', 19000), item('potato', '포테이토 L', 21000), item('cola', '콜라 1.25L', 2500)],
  },
  jokbal: {
    name: 'OO족발(예시)', kind: '족발', art: 'jokbal', fee: 4000, minOrder: 20000,
    hot: { from: at(22, 0), label: '22:00 이후', perk: '막국수 서비스(예시)' },
    menu: [item('small', '족발 소', 29000), item('noodle', '막국수', 7000), item('rice', '주먹밥', 3000)],
  },
  bunsik: {
    name: 'OO분식(예시)', kind: '분식', art: 'bunsik', fee: 3000, minOrder: 12000,
    menu: [item('tteok', '떡볶이', 5000), item('kimbap', '김밥', 3500), item('sundae', '순대', 4500)],
  },
};

// S6 HOT 구간 안내 (PRODUCT: 예 오후 3~5시, 밤 10시 이후)
const HOT_SLOTS = [
  { time: '15:00–17:00', store: 'OO카페(예시)', perk: '음료 1,000원 할인(예시)' },
  { time: '22:00 이후', store: 'OO족발(예시)', perk: '막국수 서비스(예시)' },
];

// L7 리허설 4케이스 (p37–38): 정상 · 수정 · 미응답 · 불가
const SCENARIOS = {
  normal: {
    label: '① 정상', lecture: '정상',
    desc: '내가 4번째로 참여 → 바로 마감 → 모두 송금 → 주문·수령·평가',
    focus: 'chicken', chicken: ['C', 'D'], autoSend: { C: 6, D: 11 },
  },
  edit: {
    label: '② 메뉴 수정', lecture: '수정',
    desc: '참여 후 21:00 마감 전에 메뉴를 바꾸면 내 결제액만 다시 계산',
    focus: 'chicken', chicken: ['C'], autoSend: { C: 6 },
  },
  unpaid: {
    label: '③ 미송금(이탈)', lecture: '미응답',
    desc: '참여자D가 5분 안에 보내지 않음 → 이탈 → 3명으로 재계산 → 차액 송금',
    focus: 'chicken', chicken: ['C', 'D'], autoSend: { C: 6 },
  },
  undermin: {
    label: '④ 인원 미달', lecture: '불가',
    desc: '21:10 마감 때 2명(최소 3명) → 자동취소. 송금 전이라 환불할 돈 없음',
    focus: 'pizza', chicken: ['C', 'D'], autoSend: {},
  },
  // 교수 중간 코멘트: 수령 지연 처리 기준 (4케이스 밖의 추가 장면)
  late: {
    label: '⑤ 수령 지연', lecture: '수령 지연',
    desc: '참여자D가 도착 후 10분 안에 받지 않음 → 지연 기록 → 방장이 보관하고 마감',
    focus: 'chicken', chicken: ['C', 'D'], autoSend: { C: 6, D: 11 }, noPickup: ['D'],
  },
};
const SCENARIO_ORDER = ['normal', 'edit', 'unpaid', 'undermin', 'late'];

function makeRoom(id, storeId, hostId, memberIds, opt) {
  const menu = STORES[storeId].menu;
  const people = [hostId, ...memberIds];
  return {
    id, storeId, hostId,
    min: opt.min, max: opt.max, deadline: opt.deadline, pickup: PICKUPS[0],
    status: 'recruiting', closedAt: null, closeReason: null,
    payDeadline: null, payExpired: false, diffDeadline: null,
    ordering: false, orderDeadline: null, orderedAt: null, eta: null,
    pickupDeadline: null, pickupExpired: false, stored: null, receivedAt: null, refundDeadline: null,
    members: people.map((pid, i) => ({
      id: pid,
      items: { [menu[i % menu.length].id]: 1 },
      status: pid === hostId ? 'host' : 'joined',
      paid: 0,
      at: DEMO_START - (6 - i) * MIN,
    })),
    log: [{ at: DEMO_START - 8 * MIN, text: `${PEOPLE[hostId]}가 모집을 열었어요` }],
  };
}

function buildRooms(scenarioId) {
  const scn = SCENARIOS[scenarioId];
  const chickenHost = scn.focus === 'chicken' ? 'B' : 'E';
  const pizzaHost = scn.focus === 'pizza' ? 'B' : 'E';
  return [
    makeRoom('r-chicken', 'chicken', chickenHost, scn.chicken, { min: 2, max: 4, deadline: at(21, 0) }),
    makeRoom('r-pizza', 'pizza', pizzaHost, [], { min: 3, max: 4, deadline: at(21, 10) }),
    makeRoom('r-bunsik', 'bunsik', 'G', ['H'], { min: 2, max: 3, deadline: at(21, 30) }),
    makeRoom('r-jokbal', 'jokbal', 'F', ['I'], { min: 2, max: 4, deadline: at(22, 30) }),
  ];
}
